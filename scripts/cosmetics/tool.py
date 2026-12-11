"""
Cubby kozmetik çizim aracı: Minecraft skin (64×64) ve pelerin (64×32) dokularını metin ızgaralarından
üretir.

Izgara dili
-----------
Her eşya bir palet tanımlar: tek harf → renk. `.` boş (saydam). Paletinde olmayan BÜYÜK harf, aynı
küçük harfin koyu tonudur (×0.78); böylece `s` ten, `S` ten gölgesi olur. Renk `"#rrggbb"` ya da
`("#rrggbb", gürültü)`; gürültü her pikselde ±oran kadar hafif ton farkı verir (kumaş dokusu).
Varsayılan gürültü 0.025; göz, ağız gibi keskin pikseller için 0 ver.

Bir parçanın yüzleri ayrı ızgaralardır, hepsi DIŞARIDAN BAKILDIĞI gibi yazılır:
  front  önden bakınca (sol sütun = karakterin sağı)
  back   arkadan bakınca (sol sütun = karakterin solu)
  right  karakterin sağ yanı, o yandan bakınca (sağ sütun öne bitişik)
  left   karakterin sol yanı, o yandan bakınca (sol sütun öne bitişik)
  top    üstten bakınca, ön kenar aşağıda
  bottom alttan
Yazılmayan yüz türetilir: arka satır satır önün en sık renginden, yanlar ön ve arkanın kenar
sütunlarından, üst ön ve arkanın üst satırından, alt önün alt satırından (gölgeli).

Kol ve bacak bir kez çizilir (karakterin SAĞ kolu/bacağı); sol taraf aynalanır. İstenirse `arm_l`,
`leg_l` ile ayrı çizilir. İkinci katman (`outer`) aynı dille; yazılmayan dış yüzler boş kalır,
`derive=True` verilirse onlar da türetilir.
"""

from __future__ import annotations

import random
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[2] / "web" / "public"

RGBA = tuple[int, int, int, int]
Grid = list[str]

# Parça boyutları (genişlik, yükseklik, derinlik) ve dokudaki yerleri: (iç katman, dış katman).
PARTS: dict[str, tuple[tuple[int, int, int], tuple[int, int], tuple[int, int]]] = {
    "head": ((8, 8, 8), (0, 0), (32, 0)),
    "body": ((8, 12, 4), (16, 16), (16, 32)),
    "arm_r": ((4, 12, 4), (40, 16), (40, 32)),
    "arm_l": ((4, 12, 4), (32, 48), (48, 48)),
    "leg_r": ((4, 12, 4), (0, 16), (0, 32)),
    "leg_l": ((4, 12, 4), (16, 48), (0, 48)),
}

FACES = ("top", "bottom", "right", "front", "left", "back")


def hexc(h: str) -> RGBA:
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


def shade(c: RGBA, f: float) -> RGBA:
    if c[3] == 0:
        return c
    return tuple(max(0, min(255, round(v * f))) for v in c[:3]) + (c[3],)  # type: ignore[return-value]


def mix(a: RGBA, b: RGBA, t: float) -> RGBA:
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3)) + (255,)  # type: ignore[return-value]


CLEAR: RGBA = (0, 0, 0, 0)


class Palette:
    def __init__(self, colors: dict[str, str | tuple[str, float]], noise: float = 0.025):
        self.map: dict[str, tuple[RGBA, float]] = {}
        for k, v in colors.items():
            if isinstance(v, tuple):
                self.map[k] = (hexc(v[0]), v[1])
            else:
                self.map[k] = (hexc(v), noise)

    def get(self, ch: str) -> tuple[RGBA, float]:
        if ch == ".":
            return CLEAR, 0.0
        if ch in self.map:
            return self.map[ch]
        low = ch.lower()
        if ch.isupper() and low in self.map:
            c, n = self.map[low]
            return shade(c, 0.78), n
        raise KeyError(f"palette has no {ch!r}")


# Bir yüz: piksel matrisi (satır listesi), her piksel RGBA.
Face = list[list[RGBA]]


def blank(w: int, h: int) -> Face:
    return [[CLEAR] * w for _ in range(h)]


def mirror(f: Face) -> Face:
    return [list(reversed(r)) for r in f]


def shaded(f: Face, k: float) -> Face:
    return [[shade(c, k) for c in r] for r in f]


def row_mode(row: list[RGBA]) -> RGBA:
    """En sık ton: gürültü her pikseli ayrı kıldığı için renkler kaba kovalara toplanır, kovanın ortalaması döner."""
    solid = [c for c in row if c[3]]
    if not solid:
        return CLEAR
    buckets: dict[tuple[int, int, int], list[RGBA]] = {}
    for c in solid:
        buckets.setdefault((c[0] // 24, c[1] // 24, c[2] // 24), []).append(c)
    top = max(buckets.values(), key=len)
    return tuple(round(sum(c[i] for c in top) / len(top)) for i in range(3)) + (255,)  # type: ignore[return-value]


class Canvas:
    def __init__(self, w: int, h: int, seed: int):
        self.img = Image.new("RGBA", (w, h), CLEAR)
        self.px = self.img.load()
        self.rnd = random.Random(seed)

    def put(self, x: int, y: int, f: Face):
        for j, row in enumerate(f):
            for i, c in enumerate(row):
                self.px[x + i, y + j] = c


class Skin:
    """Bir skin: `part(...)` ile parçalar çizilir, `save(ad)` ile yazılır."""

    def __init__(self, palette: Palette, slim: bool = False, seed: int = 0):
        self.pal = palette
        self.slim = slim
        self.cv = Canvas(64, 64, seed)

    # --- ızgara → yüz ---
    def grid(self, rows: Grid, w: int, h: int, where: str) -> Face:
        if len(rows) != h or any(len(r) != w for r in rows):
            sizes = sorted({len(r) for r in rows})
            raise ValueError(f"{where}: {w}×{h} bekleniyordu, {sizes}×{len(rows)} geldi")
        out: Face = []
        for r in rows:
            line = []
            for ch in r:
                c, n = self.pal.get(ch)
                if n and c[3]:
                    c = shade(c, 1 + self.cv.rnd.uniform(-n, n))
                line.append(c)
            out.append(line)
        return out

    def dims(self, name: str) -> tuple[int, int, int]:
        (w, h, d), _, _ = PARTS[name]
        if self.slim and name.startswith("arm"):
            w = 3
        return w, h, d

    def faces(self, name: str, spec: dict[str, Grid], derive: bool) -> dict[str, Face]:
        w, h, d = self.dims(name)
        size = {"top": (w, d), "bottom": (w, d), "right": (d, h), "left": (d, h), "front": (w, h), "back": (w, h)}
        f: dict[str, Face] = {}
        for k, rows in spec.items():
            if k in size:
                f[k] = self.grid(rows, *size[k], f"{name}.{k}")
        if not derive:
            return {k: f.get(k, blank(*size[k])) for k in FACES}
        front = f.get("front") or blank(w, h)
        if "back" not in f:
            f["back"] = [[row_mode(r)] * w for r in front]
        back = f["back"]
        half = d // 2
        if "right" not in f:
            # Sağ yan: solda arkaya, sağda öne bitişik.
            f["right"] = [[shade(back[j][w - 1] if i < half else front[j][0], 0.9) for i in range(d)] for j in range(h)]
        if "left" not in f:
            f["left"] = [[shade(front[j][w - 1] if i < half else back[j][0], 0.9) for i in range(d)] for j in range(h)]
        if "top" not in f:
            # Üst: alt satırı öne, üst satırı arkaya bitişik.
            f["top"] = [[shade(front[0][i] if j >= half else back[0][w - 1 - i], 1.06) for i in range(w)] for j in range(d)]
        if "bottom" not in f:
            f["bottom"] = [[shade(front[h - 1][i], 0.78) for i in range(w)] for _ in range(d)]
        return f

    def place(self, name: str, f: dict[str, Face], outer: bool):
        w, h, d = self.dims(name)
        _, inner_at, outer_at = PARTS[name]
        ox, oy = outer_at if outer else inner_at
        self.cv.put(ox + d, oy, f["top"])
        self.cv.put(ox + d + w, oy, f["bottom"])
        self.cv.put(ox, oy + d, f["right"])
        self.cv.put(ox + d, oy + d, f["front"])
        self.cv.put(ox + d + w, oy + d, f["left"])
        self.cv.put(ox + 2 * d + w, oy + d, f["back"])

    @staticmethod
    def mirrored(f: dict[str, Face]) -> dict[str, Face]:
        """Sağ kol/bacaktan sol: ön ve arka aynalanır, yanlar yer değiştirip aynalanır."""
        return {
            "front": mirror(f["front"]),
            "back": mirror(f["back"]),
            "right": mirror(f["left"]),
            "left": mirror(f["right"]),
            "top": mirror(f["top"]),
            "bottom": mirror(f["bottom"]),
        }

    # --- çizim ---
    def part(self, which: str, outer: dict[str, Grid] | None = None, derive_outer: bool = False, **faces: Grid):
        """`which`: head, body, arm, leg (ya da arm_r/arm_l/leg_r/leg_l ayrı ayrı)."""
        names = {"arm": ("arm_r", "arm_l"), "leg": ("leg_r", "leg_l")}.get(which, (which,))
        base = self.faces(names[0], faces, derive=True)
        self.place(names[0], base, outer=False)
        out = self.faces(names[0], outer, derive=derive_outer) if outer else None
        if out:
            self.place(names[0], out, outer=True)
        if len(names) == 2:
            self.place(names[1], self.mirrored(base), outer=False)
            if out:
                self.place(names[1], self.mirrored(out), outer=True)

    def save(self, name: str) -> Path:
        out = ROOT / "skins" / f"{name}.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        self.cv.img.save(out)
        return out


class Cape:
    """64×32 pelerin. Dış yüz (1,1)'den 10×16 (arkadan görünen), iç yüz (12,1). Elytra (22,0)."""

    def __init__(self, palette: Palette, seed: int = 0):
        self.pal = palette
        self.cv = Canvas(64, 32, seed)

    def grid(self, rows: Grid, w: int, h: int, where: str) -> Face:
        return Skin.grid(self, rows, w, h, where)  # type: ignore[arg-type]

    def draw(self, outer: Grid, inner: Grid | None = None, elytra: Grid | None = None):
        """`outer` 10×16 dış yüz; `inner` 10×16 iç yüz (yoksa dışın koyusu); `elytra` 10×20 kanat (yoksa dış yüz uzatılır)."""
        o = self.grid(outer, 10, 16, "cape.outer")
        if inner:
            i = self.grid(inner, 10, 16, "cape.inner")
        else:
            body = row_mode([c for r in o[1:-1] for c in r[1:-1]])
            i = [[shade(body, 0.62 * (1 + self.cv.rnd.uniform(-0.03, 0.03))) for _ in range(10)] for _ in range(16)]
        # Pelerin kutusu 10×16×1, (0,0)'dan: üst, alt, iki yan, dış, iç.
        self.cv.put(1, 0, [[shade(c, 1.05) for c in o[0]]])
        self.cv.put(11, 0, [[shade(c, 0.8) for c in o[15]]])
        self.cv.put(0, 1, [[shade(r[0], 0.85)] for r in o])
        self.cv.put(11, 1, [[shade(r[9], 0.85)] for r in o])
        self.cv.put(1, 1, o)
        self.cv.put(12, 1, i)
        # Elytra kanadı 10×20×2, (22,0)'dan.
        wing = self.grid(elytra, 10, 20, "cape.elytra") if elytra else [o[min(15, j * 16 // 20)] for j in range(20)]
        self.cv.put(24, 0, [[shade(c, 1.05) for c in wing[0]]] * 2)
        self.cv.put(34, 0, [[shade(c, 0.8) for c in wing[19]]] * 2)
        self.cv.put(22, 2, [[shade(r[0], 0.85)] * 2 for r in wing])
        self.cv.put(24, 2, wing)
        self.cv.put(34, 2, [[shade(r[9], 0.85)] * 2 for r in wing])
        self.cv.put(36, 2, [[shade(c, 0.7) for c in r] for r in wing])

    def save(self, name: str) -> Path:
        out = ROOT / "capes" / f"{name}.png"
        out.parent.mkdir(parents=True, exist_ok=True)
        self.cv.img.save(out)
        return out


# --- denetim ve önizleme ---

def check_skin(path: Path, slim: bool) -> list[str]:
    img = Image.open(path)
    errs = []
    if img.size != (64, 64) or img.mode != "RGBA":
        return [f"{path.name}: {img.size} {img.mode}"]
    px = img.load()
    # İç katman tamamen dolu olmalı (saydam iç katman oyunda siyah görünür).
    for name, ((w, h, d), at, _) in PARTS.items():
        if slim and name.startswith("arm"):
            w = 3
        ox, oy = at
        boxes = [(ox + d, oy, 2 * w, d), (ox, oy + d, 2 * d + 2 * w, h)]
        for x0, y0, bw, bh in boxes:
            for x in range(x0, x0 + bw):
                for y in range(y0, y0 + bh):
                    if px[x, y][3] != 255:
                        errs.append(f"{path.name}: {name} iç katmanda boşluk ({x},{y})")
                        break
    for x in range(64):
        for y in range(64):
            a = px[x, y][3]
            if 0 < a < 255:
                errs.append(f"{path.name}: yarı saydam piksel ({x},{y})")
    return errs[:5]


def front_view(img: Image.Image, slim: bool, back: bool = False) -> Image.Image:
    """Düz ön (ya da arka) görünüm: 16×32, iki katman üst üste."""
    out = Image.new("RGBA", (16, 32), CLEAR)
    aw = 3 if slim else 4

    def crop(name: str, outer: bool):
        (w, h, d), inner_at, outer_at = PARTS[name]
        if name.startswith("arm"):
            w = aw
        ox, oy = outer_at if outer else inner_at
        x = ox + 2 * d + w if back else ox + d
        return img.crop((x, oy + d, x + w, oy + d + h))

    # Önden bakınca karakterin sağı solda; arkadan bakınca sağda.
    spots = {
        "head": (4, 0),
        "body": (4, 8),
        "arm_r": (12, 8) if back else (4 - aw, 8),
        "arm_l": (4 - aw, 8) if back else (12, 8),
        "leg_r": (8, 20) if back else (4, 20),
        "leg_l": (4, 20) if back else (8, 20),
    }
    for outer in (False, True):
        for name, (x, y) in spots.items():
            out.alpha_composite(crop(name, outer), (x, y))
    return out


def sheet(skins: list[tuple[str, Path, bool]], capes: list[tuple[str, Path]], out: Path, scale: int = 8):
    """Gözden geçirme sayfası: her skinin önü ve arkası, her pelerinin dış ve iç yüzü."""
    cols = 6
    items: list[Image.Image] = []
    for _, p, slim in skins:
        img = Image.open(p).convert("RGBA")
        f, b = front_view(img, slim), front_view(img, slim, back=True)
        tile = Image.new("RGBA", (36, 34), (40, 40, 40, 255))
        tile.alpha_composite(f, (1, 1))
        tile.alpha_composite(b, (19, 1))
        items.append(tile)
    for _, p in capes:
        img = Image.open(p).convert("RGBA")
        tile = Image.new("RGBA", (36, 34), (40, 40, 40, 255))
        tile.alpha_composite(img.crop((1, 1, 11, 17)), (3, 4))
        tile.alpha_composite(img.crop((12, 1, 22, 17)), (14, 4))
        tile.alpha_composite(img.crop((24, 2, 34, 22)), (25, 4))
        items.append(tile)
    rows = (len(items) + cols - 1) // cols
    big = Image.new("RGBA", (cols * 36 * scale, rows * 34 * scale), (24, 24, 24, 255))
    for k, t in enumerate(items):
        t = t.resize((36 * scale, 34 * scale), Image.NEAREST)
        big.alpha_composite(t, ((k % cols) * 36 * scale, (k // cols) * 34 * scale))
    out.parent.mkdir(parents=True, exist_ok=True)
    big.save(out)

