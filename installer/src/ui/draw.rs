//! Direct2D + DirectWrite ile çizim. Ölçüler eskizle aynı (480×320 DIP); DPI'yı çizim yüzeyi karşılar.
//! Inter exe'nin içinde; yüklenemezse Segoe UI kullanılır. Ne çizileceğini `Scene` söyler.

use crate::scene::{Bar, Button, Icon, Kind, Scene};
use windows::Win32::Graphics::Direct2D::Common::*;
use windows::Win32::Graphics::Direct2D::*;
use windows::Win32::Graphics::DirectWrite::*;
use windows::core::{IUnknown, Interface, Result, w};
use windows_numerics::{Matrix3x2, Vector2};

pub const W: f32 = 480.0;
pub const H: f32 = 320.0;

const BG: u32 = 0x202020;
const SURFACE_2: u32 = 0x333333;
const SURFACE_3: u32 = 0x3d3d3d;
const TEXT: u32 = 0xf2f2f2;
const TEXT_2: u32 = 0xa0a0a0;
const TEXT_3: u32 = 0x6b6b6b;
const ACCENT: u32 = 0x6cc04a;
const DANGER: u32 = 0xff6b6b;
const DANGER_FILL: u32 = 0xe5484d;
const WARNING: u32 = 0xf0b44c;
const ON_PRIMARY: u32 = 0x151515;

const FONTS: [&[u8]; 3] = [
    include_bytes!("../../fonts/Inter-Regular.ttf"),
    include_bytes!("../../fonts/Inter-Medium.ttf"),
    include_bytes!("../../fonts/Inter-SemiBold.ttf"),
];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Hit {
    Close,
    Primary,
    Secondary,
    Link,
    Check,
}

#[derive(Clone, Copy, Default, Debug)]
pub struct Rect {
    pub l: f32,
    pub t: f32,
    pub r: f32,
    pub b: f32,
}

impl Rect {
    fn new(l: f32, t: f32, r: f32, b: f32) -> Self {
        Rect { l, t, r, b }
    }
    fn contains(&self, x: f32, y: f32) -> bool {
        x >= self.l && x < self.r && y >= self.t && y < self.b
    }
    fn d2d(&self) -> D2D_RECT_F {
        D2D_RECT_F {
            left: self.l,
            top: self.t,
            right: self.r,
            bottom: self.b,
        }
    }
}

/// Tıklanabilir yerler (son çizimden). Bunların dışı pencereyi sürükler.
#[derive(Clone, Copy, Default, Debug)]
pub struct Hits {
    pub close: Option<Rect>,
    pub primary: Option<Rect>,
    pub secondary: Option<Rect>,
    pub link: Option<Rect>,
    pub check: Option<Rect>,
}

impl Hits {
    pub fn at(&self, x: f32, y: f32) -> Option<Hit> {
        let on = |r: Option<Rect>| r.is_some_and(|r| r.contains(x, y));
        [
            (self.close, Hit::Close),
            (self.primary, Hit::Primary),
            (self.secondary, Hit::Secondary),
            (self.link, Hit::Link),
            (self.check, Hit::Check),
        ]
        .into_iter()
        .find(|(r, _)| on(*r))
        .map(|(_, h)| h)
    }
}

/// Sahnenin dışında, o anki etkileşim: üzerine gelinen ve basılan yer, belirsiz çubuğun konumu.
#[derive(Clone, Copy, Default, Debug)]
pub struct Pointer {
    pub hover: Option<Hit>,
    pub pressed: Option<Hit>,
    /// Belirsiz çubuğun konumu (0..1, döngüsel).
    pub phase: f32,
}

struct Fmt {
    f: IDWriteTextFormat,
}

pub struct Gfx {
    pub d2d: ID2D1Factory,
    dw: IDWriteFactory,
    title: Fmt,
    body: Fmt,
    meta: Fmt,
    small: Fmt,
    bar_label: Fmt,
    button: Fmt,
    link: Fmt,
    tnum: IDWriteTypography,
    round: ID2D1StrokeStyle,
    logo: ID2D1PathGeometry,
    check: ID2D1PathGeometry,
    wait: ID2D1PathGeometry,
}

fn rgb(c: u32, a: f32) -> D2D1_COLOR_F {
    let ch = |s: u32| ((c >> s) & 0xff) as f32 / 255.0;
    D2D1_COLOR_F {
        r: ch(16),
        g: ch(8),
        b: ch(0),
        a,
    }
}

fn v(x: f32, y: f32) -> Vector2 {
    Vector2 { X: x, Y: y }
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().collect()
}

/// Exe'deki Inter'i bellekten yükler (Windows 10 1703+). Olmazsa `None`: Segoe UI kullanılır.
fn inter(dw: &IDWriteFactory) -> Option<IDWriteFontCollection> {
    let load = || -> Result<IDWriteFontCollection> {
        let f5: IDWriteFactory5 = dw.cast()?;
        let loader = unsafe { f5.CreateInMemoryFontFileLoader()? };
        unsafe { f5.RegisterFontFileLoader(&loader)? };
        let builder = unsafe { f5.CreateFontSetBuilder()? };
        for data in FONTS {
            let file = unsafe {
                loader.CreateInMemoryFontFileReference(
                    dw,
                    data.as_ptr().cast(),
                    data.len() as u32,
                    None::<&IUnknown>,
                )?
            };
            unsafe { builder.AddFontFile(&file)? };
        }
        let set = unsafe { builder.CreateFontSet()? };
        let coll = unsafe { f5.CreateFontCollectionFromFontSet(&set)? };
        let (mut index, mut found) = (0u32, Default::default());
        unsafe { coll.FindFamilyName(w!("Inter"), &mut index, &mut found)? };
        if !found.as_bool() {
            return Err(windows::core::Error::empty());
        }
        coll.cast()
    };
    load().ok()
}

impl Gfx {
    pub fn new() -> Result<Self> {
        let d2d: ID2D1Factory =
            unsafe { D2D1CreateFactory(D2D1_FACTORY_TYPE_SINGLE_THREADED, None)? };
        let dw: IDWriteFactory = unsafe { DWriteCreateFactory(DWRITE_FACTORY_TYPE_SHARED)? };
        let coll = inter(&dw);
        let family = if coll.is_some() {
            w!("Inter")
        } else {
            w!("Segoe UI")
        };
        // Satır yüksekliği tarayıcıdaki gibi sabit: taban çizgisi = yarım boşluk + yükselen (Inter: 0,96875).
        let fmt = |size: f32, weight: i32, line: f32| -> Result<Fmt> {
            let f = unsafe {
                dw.CreateTextFormat(
                    family,
                    coll.as_ref(),
                    DWRITE_FONT_WEIGHT(weight),
                    DWRITE_FONT_STYLE_NORMAL,
                    DWRITE_FONT_STRETCH_NORMAL,
                    size,
                    w!("en-us"),
                )?
            };
            let baseline = (line - 1.2099 * size) / 2.0 + 0.96875 * size;
            unsafe { f.SetLineSpacing(DWRITE_LINE_SPACING_METHOD_UNIFORM, line, baseline)? };
            Ok(Fmt { f })
        };
        let tnum = unsafe { dw.CreateTypography()? };
        unsafe {
            tnum.AddFontFeature(DWRITE_FONT_FEATURE {
                nameTag: DWRITE_FONT_FEATURE_TAG_TABULAR_FIGURES,
                parameter: 1,
            })?
        };
        let round = unsafe {
            d2d.CreateStrokeStyle(
                &D2D1_STROKE_STYLE_PROPERTIES {
                    startCap: D2D1_CAP_STYLE_ROUND,
                    endCap: D2D1_CAP_STYLE_ROUND,
                    dashCap: D2D1_CAP_STYLE_ROUND,
                    lineJoin: D2D1_LINE_JOIN_ROUND,
                    miterLimit: 10.0,
                    dashStyle: D2D1_DASH_STYLE_SOLID,
                    dashOffset: 0.0,
                },
                None,
            )?
        };
        // Logo: web/lib/theme.ts LOGO ile aynı yol (viewBox 12 12 76 76).
        let logo = path(&d2d, |s| unsafe {
            let arc = |x, y| D2D1_ARC_SEGMENT {
                point: v(x, y),
                size: D2D_SIZE_F {
                    width: 16.0,
                    height: 16.0,
                },
                rotationAngle: 0.0,
                sweepDirection: D2D1_SWEEP_DIRECTION_COUNTER_CLOCKWISE,
                arcSize: D2D1_ARC_SIZE_SMALL,
            };
            s.BeginFigure(v(72.0, 28.0), D2D1_FIGURE_BEGIN_HOLLOW);
            s.AddLine(v(44.0, 28.0));
            s.AddArc(&arc(28.0, 44.0));
            s.AddLine(v(28.0, 56.0));
            s.AddArc(&arc(44.0, 72.0));
            s.AddLine(v(72.0, 72.0));
            s.EndFigure(D2D1_FIGURE_END_OPEN);
        })?;
        let check = polyline(&d2d, &[(13.0, 22.5), (19.0, 28.5), (31.0, 15.5)])?;
        let wait = polyline(&d2d, &[(22.0, 13.0), (22.0, 23.0), (28.0, 27.0)])?;
        Ok(Gfx {
            title: fmt(24.0, 650, 29.0)?,
            body: fmt(14.0, 400, 21.0)?,
            meta: fmt(13.0, 400, 16.0)?,
            small: fmt(12.0, 400, 15.0)?,
            bar_label: fmt(12.0, 550, 15.0)?,
            button: fmt(14.0, 650, 17.0)?,
            link: fmt(13.0, 550, 16.0)?,
            tnum,
            round,
            logo,
            check,
            wait,
            d2d,
            dw,
        })
    }

    fn layout(&self, text: &str, f: &Fmt, max_w: f32) -> Result<IDWriteTextLayout> {
        unsafe { self.dw.CreateTextLayout(&wide(text), &f.f, max_w, 1000.0) }
    }

    fn width(l: &IDWriteTextLayout) -> Result<f32> {
        let mut m = DWRITE_TEXT_METRICS::default();
        unsafe { l.GetMetrics(&mut m)? };
        Ok(m.widthIncludingTrailingWhitespace)
    }

    fn height(l: &IDWriteTextLayout) -> Result<f32> {
        let mut m = DWRITE_TEXT_METRICS::default();
        unsafe { l.GetMetrics(&mut m)? };
        Ok(m.height)
    }

    /// Logoyu (x, y)'ye `size` büyüklüğünde çizer.
    fn draw_logo(&self, rt: &ID2D1RenderTarget, x: f32, y: f32, size: f32) -> Result<()> {
        let k = size / 76.0;
        let m = Matrix3x2 {
            M11: k,
            M12: 0.0,
            M21: 0.0,
            M22: k,
            M31: x - 12.0 * k,
            M32: y - 12.0 * k,
        };
        unsafe {
            rt.SetTransform(&m);
            rt.DrawGeometry(&self.logo, &brush(rt, TEXT, 1.0)?, 15.0, &self.round);
            let r = D2D1_ROUNDED_RECT {
                rect: D2D_RECT_F {
                    left: 66.0,
                    top: 43.0,
                    right: 80.0,
                    bottom: 57.0,
                },
                radiusX: 5.0,
                radiusY: 5.0,
            };
            rt.FillRoundedRectangle(&r, &brush(rt, ACCENT, 1.0)?);
            rt.SetTransform(&Matrix3x2::identity());
        }
        Ok(())
    }

    fn draw_icon(&self, rt: &ID2D1RenderTarget, icon: Icon, x: f32, y: f32) -> Result<()> {
        let (color, alpha) = match icon {
            Icon::Logo => return self.draw_logo(rt, x, y, 44.0),
            Icon::Check => (ACCENT, 0.16),
            Icon::Error => (DANGER, 0.14),
            Icon::Wait => (WARNING, 0.15),
        };
        let fg = brush(rt, color, 1.0)?;
        unsafe {
            let e = D2D1_ELLIPSE {
                point: v(x + 22.0, y + 22.0),
                radiusX: 22.0,
                radiusY: 22.0,
            };
            rt.FillEllipse(&e, &brush(rt, color, alpha)?);
            rt.SetTransform(&Matrix3x2::translation(x, y));
            match icon {
                Icon::Check => rt.DrawGeometry(&self.check, &fg, 3.5, &self.round),
                Icon::Wait => rt.DrawGeometry(&self.wait, &fg, 3.5, &self.round),
                _ => {
                    rt.DrawLine(v(22.0, 12.0), v(22.0, 25.0), &fg, 3.5, &self.round);
                    rt.FillEllipse(
                        &D2D1_ELLIPSE {
                            point: v(22.0, 31.5),
                            radiusX: 2.3,
                            radiusY: 2.3,
                        },
                        &fg,
                    );
                }
            }
            rt.SetTransform(&Matrix3x2::identity());
        }
        Ok(())
    }

    fn text(
        &self,
        rt: &ID2D1RenderTarget,
        l: &IDWriteTextLayout,
        x: f32,
        y: f32,
        color: u32,
    ) -> Result<()> {
        unsafe {
            rt.DrawTextLayout(
                v(x, y),
                l,
                &brush(rt, color, 1.0)?,
                D2D1_DRAW_TEXT_OPTIONS_NONE,
            )
        };
        Ok(())
    }

    pub fn draw(&self, rt: &ID2D1RenderTarget, s: &Scene, p: Pointer) -> Result<Hits> {
        let mut hits = Hits::default();
        unsafe {
            rt.SetTransform(&Matrix3x2::identity());
            rt.SetTextAntialiasMode(D2D1_TEXT_ANTIALIAS_MODE_GRAYSCALE);
            rt.Clear(Some(&rgb(BG, 1.0)));
        }

        // Başlık çubuğu: logo, ad, kapat.
        self.draw_logo(rt, 14.0, 10.0, 16.0)?;
        let name = self.layout(s.app, &self.bar_label, 200.0)?;
        self.text(rt, &name, 38.0, 18.0 - 7.5, TEXT_2)?;
        let close = Rect::new(438.0, 4.0, 474.0, 32.0);
        if s.closable {
            hits.close = Some(close);
            if p.hover == Some(Hit::Close) {
                let a = if p.pressed == Some(Hit::Close) {
                    0.12
                } else {
                    0.08
                };
                fill_round(rt, close, 6.0, 0xffffff, a)?;
            }
        }
        let cross = brush(rt, if s.closable { TEXT_2 } else { TEXT_3 }, 1.0)?;
        let (cx, cy, d) = (456.0, 18.0, 4.5);
        unsafe {
            rt.DrawLine(
                v(cx - d, cy - d),
                v(cx + d, cy + d),
                &cross,
                1.25,
                &self.round,
            );
            rt.DrawLine(
                v(cx - d, cy + d),
                v(cx + d, cy - d),
                &cross,
                1.25,
                &self.round,
            );
        }

        // Gövde.
        self.draw_icon(rt, s.icon, 32.0, 50.0)?;
        let title = self.layout(s.title, &self.title, 416.0)?;
        if let Ok(l1) = title.cast::<IDWriteTextLayout1>() {
            let len = s.title.encode_utf16().count() as u32;
            unsafe {
                l1.SetCharacterSpacing(
                    0.0,
                    -0.24,
                    0.0,
                    DWRITE_TEXT_RANGE {
                        startPosition: 0,
                        length: len,
                    },
                )?
            };
        }
        self.text(rt, &title, 32.0, 112.0, TEXT)?;
        let mut y = 112.0 + Self::height(&title)? + 8.0;
        let mut below = y;
        if let Some(text) = s.text {
            let l = self.layout(text, &self.body, 380.0)?;
            self.text(rt, &l, 32.0, y, if s.text_danger { DANGER } else { TEXT_2 })?;
            below = y + Self::height(&l)?;
        }
        if let Some(c) = s.check {
            let top = below + 16.0;
            let label = self.layout(c.label, &self.body, 360.0)?;
            let lw = Self::width(&label)?;
            let row = Rect::new(28.0, top - 4.0, 32.0 + 28.0 + lw + 6.0, top + 24.0);
            hits.check = Some(row);
            let on = p.hover == Some(Hit::Check);
            let bx = Rect::new(32.0, top + 1.0, 50.0, top + 19.0);
            if c.checked {
                fill_round(rt, bx, 5.0, DANGER_FILL, 1.0)?;
                let fg = brush(rt, 0xffffff, 1.0)?;
                unsafe {
                    // Onay işareti 44×44 simgede; kutunun ortasına küçültülür.
                    let k = 0.42;
                    rt.SetTransform(&Matrix3x2 {
                        M11: k,
                        M12: 0.0,
                        M21: 0.0,
                        M22: k,
                        M31: bx.l + 9.0 - 22.0 * k,
                        M32: bx.t + 9.0 - 22.0 * k,
                    });
                    rt.DrawGeometry(&self.check, &fg, 5.5, &self.round);
                    rt.SetTransform(&Matrix3x2::identity());
                }
            } else {
                fill_round(rt, bx, 5.0, if on { SURFACE_3 } else { SURFACE_2 }, 1.0)?;
                stroke_round(rt, bx, 5.0, 0xffffff, if on { 0.32 } else { 0.18 })?;
            }
            self.text(
                rt,
                &label,
                60.0,
                top - 0.5,
                if on || c.checked { TEXT } else { TEXT_2 },
            )?;
        }
        if let Some(bar) = s.bar {
            y += 22.0;
            let track = Rect::new(32.0, y, 448.0, y + 8.0);
            fill_round(rt, track, 4.0, SURFACE_3, 1.0)?;
            match bar {
                Bar::Fraction(f) => {
                    let w = (416.0 * f.clamp(0.0, 1.0)).max(8.0);
                    fill_round(rt, Rect::new(32.0, y, 32.0 + w, y + 8.0), 4.0, ACCENT, 1.0)?;
                }
                Bar::Indeterminate => self.indeterminate(rt, track, p.phase)?,
            }
            let my = y + 8.0 + 10.0;
            let tn = |text: &str| -> Result<IDWriteTextLayout> {
                let l = self.layout(text, &self.meta, 416.0)?;
                let len = text.encode_utf16().count() as u32;
                unsafe {
                    l.SetTypography(
                        &self.tnum,
                        DWRITE_TEXT_RANGE {
                            startPosition: 0,
                            length: len,
                        },
                    )?
                };
                Ok(l)
            };
            self.text(rt, &tn(&s.meta.0)?, 32.0, my, TEXT_2)?;
            let r = tn(&s.meta.1)?;
            self.text(rt, &r, 448.0 - Self::width(&r)?, my, TEXT_2)?;
        }

        // Alt: solda bilgi ya da bağlantı, sağda düğmeler.
        let mut left_edge = 456.0;
        if let Some(b) = s.primary {
            let r = self.button(rt, b, left_edge, Hit::Primary, p)?;
            left_edge = r.l;
            if b.enabled {
                hits.primary = Some(r);
            }
        }
        if let Some(b) = s.secondary {
            let right = if s.primary.is_some() {
                left_edge - 8.0
            } else {
                left_edge
            };
            let r = self.button(rt, b, right, Hit::Secondary, p)?;
            left_edge = r.l;
            if b.enabled {
                hits.secondary = Some(r);
            }
        }
        let max_left = left_edge - 16.0 - 32.0;
        if let Some(link) = s.link {
            let l = self.layout(link, &self.link, max_left)?;
            let lw = Self::width(&l)?;
            let on = p.hover == Some(Hit::Link);
            let top = 276.0 - 8.0;
            self.text(rt, &l, 32.0, top, if on { TEXT } else { TEXT_2 })?;
            let under = brush(rt, 0xffffff, if on { 0.5 } else { 0.25 })?;
            let uy = top + 12.6 + 3.0;
            unsafe { rt.DrawLine(v(32.0, uy), v(32.0 + lw, uy), &under, 1.0, None) };
            hits.link = Some(Rect::new(28.0, top - 6.0, 36.0 + lw, top + 22.0));
        } else if let Some(info) = &s.info {
            let l = self.layout(info, &self.small, max_left)?;
            unsafe {
                l.SetWordWrapping(DWRITE_WORD_WRAPPING_NO_WRAP)?;
                let sign = self.dw.CreateEllipsisTrimmingSign(&self.small.f)?;
                let trim = DWRITE_TRIMMING {
                    granularity: DWRITE_TRIMMING_GRANULARITY_CHARACTER,
                    delimiter: 0,
                    delimiterCount: 0,
                };
                l.SetTrimming(&trim, &sign)?;
            }
            self.text(rt, &l, 32.0, 276.0 - 7.5, TEXT_3)?;
        }
        Ok(hits)
    }

    /// Sağ kenarı `right` olan düğme; kapladığı yeri döndürür.
    fn button(
        &self,
        rt: &ID2D1RenderTarget,
        b: Button,
        right: f32,
        hit: Hit,
        p: Pointer,
    ) -> Result<Rect> {
        let l = self.layout(b.label, &self.button, 300.0)?;
        let tw = Self::width(&l)?;
        let r = Rect::new(right - tw - 44.0, 256.0, right, 296.0);
        let on = p.hover == Some(hit) && b.enabled;
        let down = on && p.pressed == Some(hit);
        let pick = |base: u32, hover: u32, press: u32| {
            if down {
                press
            } else if on {
                hover
            } else {
                base
            }
        };
        let (bg, fg) = match (b.kind, b.enabled) {
            (_, false) => (SURFACE_3, TEXT_3),
            (Kind::Primary, _) => (pick(0xffffff, 0xe8e8e8, 0xd4d4d4), ON_PRIMARY),
            (Kind::Ghost, _) => (pick(SURFACE_2, SURFACE_3, 0x474747), TEXT),
            (Kind::Danger, _) => (pick(DANGER_FILL, 0xd63e43, 0xc2373c), 0xffffff),
        };
        fill_round(rt, r, 12.0, bg, 1.0)?;
        self.text(rt, &l, r.l + 22.0, 276.0 - 8.5, fg)?;
        Ok(r)
    }

    /// Kurulumun süresi bilinmez: çubukta uçları silik bir parça akar.
    fn indeterminate(&self, rt: &ID2D1RenderTarget, track: Rect, phase: f32) -> Result<()> {
        let w = (track.r - track.l) * 0.34;
        let x0 = track.l - w + (track.r - track.l + w) * phase;
        let stop = |position, a| D2D1_GRADIENT_STOP {
            position,
            color: rgb(ACCENT, a),
        };
        let stops = [
            stop(0.0, 0.0),
            stop(0.4, 1.0),
            stop(0.6, 1.0),
            stop(1.0, 0.0),
        ];
        unsafe {
            let coll =
                rt.CreateGradientStopCollection(&stops, D2D1_GAMMA_2_2, D2D1_EXTEND_MODE_CLAMP)?;
            let props = D2D1_LINEAR_GRADIENT_BRUSH_PROPERTIES {
                startPoint: v(x0, track.t),
                endPoint: v(x0 + w, track.t),
            };
            let b = rt.CreateLinearGradientBrush(&props, None, &coll)?;
            rt.PushAxisAlignedClip(&track.d2d(), D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
            rt.FillRectangle(&Rect::new(x0, track.t, x0 + w, track.b).d2d(), &b);
            rt.PopAxisAlignedClip();
        }
        Ok(())
    }
}

fn brush(rt: &ID2D1RenderTarget, c: u32, a: f32) -> Result<ID2D1SolidColorBrush> {
    unsafe { rt.CreateSolidColorBrush(&rgb(c, a), None) }
}

fn fill_round(rt: &ID2D1RenderTarget, r: Rect, radius: f32, c: u32, a: f32) -> Result<()> {
    let rr = D2D1_ROUNDED_RECT {
        rect: r.d2d(),
        radiusX: radius,
        radiusY: radius,
    };
    unsafe { rt.FillRoundedRectangle(&rr, &brush(rt, c, a)?) };
    Ok(())
}

fn stroke_round(rt: &ID2D1RenderTarget, r: Rect, radius: f32, c: u32, a: f32) -> Result<()> {
    let inset = Rect::new(r.l + 0.5, r.t + 0.5, r.r - 0.5, r.b - 0.5);
    let rr = D2D1_ROUNDED_RECT {
        rect: inset.d2d(),
        radiusX: radius,
        radiusY: radius,
    };
    unsafe { rt.DrawRoundedRectangle(&rr, &brush(rt, c, a)?, 1.0, None) };
    Ok(())
}

fn path(d2d: &ID2D1Factory, build: impl FnOnce(&ID2D1GeometrySink)) -> Result<ID2D1PathGeometry> {
    unsafe {
        let p = d2d.CreatePathGeometry()?;
        let sink = p.Open()?;
        build(&sink);
        sink.Close()?;
        Ok(p)
    }
}

fn polyline(d2d: &ID2D1Factory, pts: &[(f32, f32)]) -> Result<ID2D1PathGeometry> {
    path(d2d, |s| unsafe {
        s.BeginFigure(v(pts[0].0, pts[0].1), D2D1_FIGURE_BEGIN_HOLLOW);
        for p in &pts[1..] {
            s.AddLine(v(p.0, p.1));
        }
        s.EndFigure(D2D1_FIGURE_END_OPEN);
    })
}
