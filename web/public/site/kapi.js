/*
 * Giriş sayfalarının sahnesi: karlı bir gece, bahçe kapısının dışındasın; içeride arkadaşların ateşin başında.
 * Kod sayfasında kuş dışarıdan gelip mektubu posta kutusuna bırakır, bayrak kalkar; her hane bir feneri yakar, altıncıda kapı açılır. Kayıtta içeridesin: seçtiğin yüz ve yazdığın ad
 * hemen sende görünür. Form sahnesiz de aynen çalışır; sahne forma dokunmaz, yalnız dinler.
 */
(() => {
"use strict";
const html = document.documentElement, cv = document.getElementById("kapi");
if (!cv || !html.classList.contains("k3")) return;
const kapat = () => html.classList.remove("k3");
let M = null;
try { M = window.CubbyMotor && window.CubbyMotor(cv); } catch (e) { console.error("sahne", e); }
if (!M) return kapat();
const { mul, reduce, cl, mix, u, sm, ara, hash, norm, model, box, vao, P, LAMP, lin, tik } = M, kutu = cv.parentElement, SEN = html.lang === "en" ? "You" : "Sen";
const $ = (s) => document.querySelector(s), bekle = $("#s");
let otp, kayit;   // o anki kart; sayfa yenilenmeden değişir (bkz. `sayfa`)
const oku = () => { otp = $("form.otp"); kayit = $('form[action$="op=signup"]'); };
oku();

/* ── dünya ── */
P.grass = lin("#aebdce"); [P.roof, P.roof2] = ["#5a4a78", "#4d3f68"].map(lin);
const { put, EK, ISIK, fener, orgu, ada, ev, ocak } = M.dunya(), ATES = [3.6, .5, -1.6], KUTU = [-3.2, 6.2];
const yuk = (x, z) => (x >= -6 && x <= 3 && z >= -8) || z > -4 ? 0 : cl(Math.round((-z - 4) * .6 + hash(Math.round(x / 2), Math.round(z / 2), 9) - .4), 0, 2);
ada(9.4, yuk); ev(() => -1);
for (let i = 0; i <= 2; i++) for (const z of i === 2 ? [-6, -5, -4] : [-8 + i, -2 - i]) EK.push([[-1.5, 3.56 + i, z], [7.04, .14, 1.04], P.snow, -1]);   // çatıda kar
const cam = (x, z, h) => { const y = yuk(x, z); for (let i = 1; i <= h; i++) { if (i <= 2) put(x, y + i, z, P.log, -1); const r = i < 2 ? 0 : i === h ? .5 : 1 + ((h - i) % 2 ? 1 : .3); if (i >= 2) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.hypot(a, b) <= r && (i > 2 || a || b)) { put(x + a, y + i, z + b, P.pine, -1); if ((h - i) % 2 || i === h) EK.push([[x + a, y + i + .54, z + b], [1.02, .12, 1.02], P.snow, -1]); } } };
cam(6, -4, 7); cam(-7, -2, 6); cam(4, -8, 6);
// çit ve kapının direkleri (z = 2)
for (let x = -9; x <= 9; x++) { if (Math.abs(x) <= 1 || Math.hypot(x, 2) > 8.9) continue; EK.push([[x, .95, 2], [.22, .9, .22], P.log, -1], [[x, 1.42, 2], [.3, .08, .3], P.snow, -1], [[x, .8, 2], [1, .14, .1], P.plank2, -1], [[x, 1.15, 2], [1, .14, .1], P.plank2, -1]); }
for (const q of [-1.35, 1.35]) { EK.push([[q, 1.5, 2], [.42, 2, .42], P.log, -1], [[q, 2.56, 2], [.56, .12, .56], P.stone2, -1], [[q, 2.84, 2], [.4, .44, .4], LAMP, -2, 3]); ISIK.push([[q, 2.9, 2.3], [1, .55, .22], -1, 1]); }
for (let z = -2; z <= 7; z++) EK.push([[z < 0 ? -1 : z < 1 ? -.6 : 0, .53, z], [1.3, .08, .98], P.stone, -1]);
// altı fener: her hane birini yakar
const FEN = [[-1.5, 7.2], [1.5, 7.2], [-1.5, 5.6], [1.5, 5.6], [-1.5, 4], [1.5, 4]], fb = (i) => .2 + i * .2;
FEN.forEach(([x, z], i) => { EK.push([[x, .9, z], [.16, .8, .16], P.log, -1], [[x, 1.44, z], [.34, .34, .34], P.stone2, -1], [[x, 1.66, z], [.44, .1, .44], P.snow, -1], [[x, 1.44, z], [.4, .3, .4], LAMP, fb(i), 3]); });
// posta kutusu
EK.push([[KUTU[0], .95, KUTU[1]], [.18, .9, .18], P.log, -1], [[KUTU[0], 1.6, KUTU[1]], [.62, .5, .9], lin("#c9504a"), -1], [[KUTU[0], 1.89, KUTU[1]], [.66, .1, .94], P.snow, -1], [[KUTU[0], 1.6, KUTU[1] + .46], [.44, .32, .04], lin("#8f322d"), -1]);
ISIK.push([[-1.4, 2.3, -1.6], [1, .6, .26], -1, 1.8]);
ocak(ATES, -1);
const W_ = orgu();

/* oynayan parçalar: kapının iki kanadı, posta bayrağı, kar */
const parca = (kur) => { const o = []; kur((c, s, r, k = 0) => box(o, c, s, r, -1, k)); return { parts: [[vao(o), [0, 0, 0], ""]] }; };
const KANAT = [1, -1].map((q) => parca((b) => { for (let i = 0; i < 4; i++) b([q * (.16 + i * .29), .82, 0], [.25, 1.25 + (i % 2) * .14, .12], i % 2 ? P.plank : P.plank2, 6); b([q * .58, .5, .02], [1.12, .12, .17], P.log); b([q * .58, 1.15, .02], [1.12, .12, .17], P.log); }));
const BAYRAK = parca((b) => { b([0, .28, 0], [.06, .56, .06], P.log); b([0, .46, .16], [.07, .22, .34], lin("#e5484d")); });
const KAR = parca((b) => { for (let i = 0; i < 130; i++) { const r = .05 + hash(i, 4) * .06; b([(hash(i, 1) - .5) * 34, hash(i, 2) * 16, (hash(i, 3) - .5) * 26], [r, r, r], P.snow); } });
// kuş ve taşıdığı mektup (K7M-2QX'in kuşu); ön yüzü +z
const Y1 = lin("#5fae3c"), Y2 = lin("#4a9330"), Y3 = lin("#7cc653"), KARA = lin("#15161a"), TURUNCU = lin("#e0813a");
const KUS = parca((b) => {
  b([0, 0, 0], [.42, .36, .6], Y1); b([0, -.12, .02], [.36, .16, .5], Y3); b([0, .26, .32], [.34, .34, .34], Y3); b([0, .46, .28], [.14, .12, .2], Y2);
  for (const q of [-1, 1]) { b([q * .175, .28, .4], [.02, .12, .1], KARA); b([q * .19, .31, .42], [.02, .04, .04], P.snow); b([q * .1, -.24, .02], [.07, .14, .1], TURUNCU); }
  b([0, .22, .54], [.12, .09, .14], TURUNCU); b([0, .06, -.42], [.3, .08, .34], Y2); b([0, .07, -.66], [.2, .07, .2], Y3);
});
const TUY = [1, -1].map((q) => parca((b) => { b([q * .24, 0, 0], [.48, .08, .46], Y2); b([q * .62, .01, -.03], [.34, .06, .36], Y1); b([q * .86, .02, -.07], [.2, .05, .22], Y3); }));
const ZARF = parca((b) => { b([0, 0, 0], [.72, .48, .07], lin("#f3ead6")); for (let i = 0; i < 5; i++) for (const q of i ? [-1, 1] : [0]) for (const z of [-.04, .04]) b([q * i * .08, -.04 + i * .055, z], [.085, .06, .02], Y2); for (const z of [-.055, .055]) b([0, -.05, z], [.12, .12, .03], lin("#e5484d")); });
const KIV = ["#6CC04A", "#d9f7c4"].map((c) => parca((b) => b([0, 0, 0], [.17, .17, .17], lin(c), 3)));
const d0 = (on) => ({ w: 0, kol: 0, n: 0, son: false, on });

/* ── insanlar ── */
let kirli = true;
const { HALK, giyin, hazir, saka, etiketle } = M.insanlar(cv, kutu, [[.42, .10, .20], [.12, .16, .34], [.20, .42, .13], [.45, .24, .06]], () => { kirli = true; });
[4, 2, 0, 6].forEach((n, i) => giyin(HALK[i], hazir(n)));
const YER = [null, [5.6, -1.2], [2.6, -3.4], [1.7, -.5]];
// kuş: "yok", "gel" (mektupla dışarıdan), "kon" (kutunun üstünde), "git" (yeni mektup almaya). `istek`: sıradaki iş
let kusH = otp && !reduce && !$(".card .err") ? "gel" : otp || kayit ? "kon" : "yok", istek = "";
const h = { s: 0, bay: kusH === "kon" ? 1 : 0, ac: kayit ? 1 : 0 }, g = { s: 0, bay: h.bay, ac: h.ac, gir: h.ac, ic: h.ac, don: 0, ku: -.5, t: 0, kt: 0 };
let ad = SEN, dur = false, giris = reduce ? 1 : 0;
const sarma = (f) => Math.atan2(Math.sin(f), Math.cos(f));
function kisiAt(i, t) {
  const d = { w: 0, kol: 0, n: reduce ? 0 : Math.sin(t * 2.2 + i * 2) * .03, son: false, ry: 0 }, el = reduce ? .7 : .85 + .12 * Math.sin(t * 11 + i);
  if (!i) {
    // kapıdan yürür (gir), içeride bize döner (ic); yanlış kodda dönüp geri çıkar (don)
    const k = g.gir, q = sm(g.ic); d.p = [mix(0, -.3, q), .58, mix(mix(6.4, -.4, k), .2, q)]; d.ry = Math.PI + .5 * (1 - sm(u(g.ac, 0, .4))) + Math.PI * g.don; d.ry += sarma(.35 - d.ry) * q;
    d.w = k > 0 && k < 1 ? Math.sin(k * 15) * .8 : Math.sin(g.ic * Math.PI * 2) * .35;
    if (kayit) d.kol = Math.max(ara(g.kt, .5, .8, 2.3, 2.7), 1 - u(t - degisti, 1, 1.4)) * el;
    else if (!k && (kusH === "gel" || kusH === "git")) { const gel = kusH === "gel"; d.ry += sarma(Math.atan2(kus[0], kus[2] - 6.4) - d.ry) * (gel ? ara(g.ku, .3, .8, 2.6, 3) : ara(g.ku, 0, .4, 1.1, 1.6)); d.kol = gel ? ara(g.ku, .9, 1.2, 2.1, 2.5) * el : 0; }
  } else {
    const [x, z] = YER[i], ates = Math.atan2(ATES[0] - x, ATES[2] - z), sana = Math.atan2(-x, mix(6.4, .2, g.ic) - z), bak = sm(u(g.ac, .1, .6)); d.p = [x, .5, z];
    const f = sarma(sana - ates); d.ry = ates + f * (i === 3 ? Math.max(bak, .55) : bak); d.kol = (kayit ? Math.max(ara(g.kt, i * .2, .3 + i * .2, 2.4, 2.9), bak * (1 - g.ic)) : bak) * el;
  }
  saka(HALK[i], d, t); return d;
}
let degisti = -9;

/* ── kare ── */
const GOK = ["#0b1328", "#33406a", "#1a2238"].map(lin);
const TEPE = [KUTU[0], 2.25, KUTU[1]], AGIZ = [KUTU[0], 1.6, KUTU[1] + .5];
// kuşun yolu, kutudan geriye: önünden dolanır, evin üstünden geçer, göğün solundan gelir
const NOK = [[-3.4, 2.2, 5.2], TEPE, [-1.5, 3, 8.4], [1.7, 3.4, 8.6], [4.6, 4.9, 5.6], [3.2, 6.8, 1.6], [-1, 8, .6], [-5.5, 9.8, 0], [-11, 13.5, -1], [-15, 16, -2]], NS = NOK.length - 3;
const YOL = (k) => { const f = cl(k) * NS, i = Math.min(NS - 1, Math.floor(f)), t = f - i, [a, b, c, d] = NOK.slice(i, i + 4); return [0, 1, 2].map((j) => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t)); };
const UCUS = 2.3, GEL = 3, GIT = 1.7;   // saniye: kutunun üstüne varış, konup bitiş, gidiş
let kus = TEPE;
/** Kuşun ve getirdiği mektubun bu andaki yeri. */
function kusAt(t) {
  const gelis = kusH === "gel", git = kusH === "git"; if (kusH === "yok" || (gelis && g.ku <= 0)) return [];
  const q = g.ku, k = gelis ? Math.pow(1 - u(q, 0, UCUS), 1.45) : git ? Math.pow(u(q, .2, GIT), 1.4) : 0, uc = gelis ? 1 - u(q, 2.72, GEL) : git ? u(q, 0, .2) : 0;   // k: yolda kalan, uc: kanatlar açık mı
  const p = YOL(k); if (gelis) p[1] += .8 * (1 - sm(u(q, 2.55, 2.9))) * u(k, .06, 0); if (git) p[1] += .5 * sm(u(q, 0, .25)) * u(k, .1, 0);
  let ry = .5 + (reduce ? 0 : Math.sin(t * .7) * .35), rx = 0, rz = 0;
  if (k > 0) {
    const yon = (i) => { const a = YOL(i - .012), b = YOL(i + .012); return [0, 1, 2].map((j) => (a[j] - b[j]) * (git ? -1 : 1)); }, sar = sarma, v = yon(k), v2 = yon(git ? Math.min(.98, k + .04) : Math.max(.012, k - .04)), w = sm(u(k, 0, .05)), y = Math.atan2(v[0], v[2]);
    ry += sar(y - ry) * w; rx = -Math.atan2(v[1], Math.hypot(v[0], v[2])) * .7 * w; rz = cl(-sar(Math.atan2(v2[0], v2[2]) - y) * 1.6, -.6, .6) * w;
  } else if (!uc && !reduce) rx = Math.max(0, Math.sin(t * 1.3) - .86) * 2.4;            // beklerken eğilip bakar
  const by = 1.05 + .4 * sm(u(k, .02, .14)), on = model(p, ry, [0, 0, 0], rx, rz, by), cirp = uc * (Math.sin(q * 26) * .75 + .12) - (1 - uc) * 1.38;
  const L = [{ h: KUS, d: d0(on) }, ...TUY.map((h, i) => ({ h, d: d0(mul(on, model([0, 0, 0], 0, [i ? -.2 : .2, .1, -.02], 0, (i ? -1 : 1) * cirp))) }))];
  const al = gelis ? 1 - sm(u(q, 2.3, 2.65)) : 0;                                        // mektup ayaklarında; kutuya varınca içine düşer
  if (al > .01) {
    const m = [p[0], p[1] - .5 * by, p[2]].map((c, j) => mix(AGIZ[j], c, al)), yay = Math.sin(al * Math.PI) * .5; m[1] += yay; m[2] += yay;
    L.push({ h: ZARF, d: d0(model(m, mix(0, ry, al), [0, 0, 0], mix(-1.57, .18 * Math.sin(q * 9), al), 0, mix(.6, by, al))) });
  }
  // ardında kalan kıvılcımlar: geçtiği yerde doğar, düşerken söner
  if (k > 0) for (let i = 0; i < 16; i++) {
    const kk = k + (git ? -1 : 1) * (i + 1.5) * .013; if (kk >= 1 || kk <= 0) break;
    const y = YOL(kk); L.push({ h: KIV[i % 2], d: d0(model([y[0] + (hash(i, 1) - .5) * .5, y[1] - .25 - i * .05 + (hash(i, 2) - .5) * .5, y[2] + (hash(i, 3) - .5) * .5], q * 3 + i, [0, 0, 0], q * 2 + i, 0, (1 - i / 16) * (.5 + hash(i, 5) * .7))) });
  }
  kus = p; return L;
}

function ciz(t) {
  const asp = M.boyut(), dik = asp < 1.25, sar = reduce ? 0 : 1, UC = kusAt(t), S = HALK.map((k, i) => ({ h: k, d: kisiAt(i, t) })), a = sm(g.ac) * 1.75, kay = (t * .7) % 16;
  M.kare({
    s: g.s, t, hedef: [0, 2.2, .4], uz: (dik ? 35 : 28.5) + (1 - sm(giris)) * 5 - sm(g.gir) * 1.5, yon: .42 + Math.sin(t * .2) * .03 * sar, egim: .30 + Math.sin(t * .31) * .006 * sar, kay: dik ? 0 : .34, kayY: dik ? .06 : .02,
    gun: norm([-.45, .8, .5]), gunR: [.42, .50, .78], gok: GOK, gece: 1, pen: 1, perde: 2, sade: 1, ay: 4,
    L: [[[ATES[0], 1.5, ATES[2]], [1, .56, .27], 2.2 * tik(t, 0)], ...ISIK.map(([p, r, , k], i) => [p, r, k * (.93 + .07 * tik(t, i + 2))]), ...[0, 2, 4].map((i) => [[0, 1.6, FEN[i][1]], [1, .58, .25], 0.42 * (u(g.s, fb(i), fb(i) + .1) + u(g.s, fb(i + 1), fb(i + 1) + .1))])],
    orgu: W_, kisiler: [...S, ...UC, { h: KANAT[0], d: d0(model([-1.14, .5, 2], a)) }, { h: KANAT[1], d: d0(model([1.14, .5, 2], -a)) }, { h: BAYRAK, d: d0(model([KUTU[0] + .36, 1.5, KUTU[1]], 0, [0, 0, 0], (1 - sm(g.bay)) * 1.5)) }, ...(reduce ? [] : [0, 16].map((y) => ({ h: KAR, d: d0(model([Math.sin(t * .3) * .6, y - kay, -2], 0)) })))],
    ates: [ATES, 1], izler: [], duman: [[-3, 6.7, -6], 1], G: 20, gm: [0, 0, 0],
  });
  etiketle(S, (i) => i ? "" : ad, () => giris > .3);
}
M.basla(cv, (dt, t) => {
  if (reduce) { if (!kirli) return; kirli = false; kusH = otp || kayit ? "kon" : "yok"; h.bay = kusH === "kon" ? 1 : 0; g.ic = kayit ? 1 : 0; g.s = h.s; g.bay = h.bay; g.ac = g.gir = h.ac; }
  else {
    giris = Math.min(1, giris + dt / 1.8); g.t += dt; if (!dur) g.ku += dt;
    if (kusH === "gel") { if (g.ku > 2.65) h.bay = 1; if (g.ku >= GEL) kusH = "kon"; }
    else if (kusH === "git") { if (g.ku >= GIT) kusH = "yok"; }
    else if (istek) { if (kusH === "kon") { kusH = "git"; g.ku = 0; h.bay = 0; if (istek === "git") istek = ""; } else { if (istek === "gel") { kusH = "gel"; g.ku = -.15; } istek = ""; } }
    const disari = !h.ac && g.gir > 0; g.don += ((disari ? 1 : 0) - g.don) * (1 - Math.exp(-dt * 10));
    g.ic = kayit && g.gir >= 1 ? Math.min(1, g.ic + dt / .9) : kayit ? g.ic : Math.max(0, g.ic - dt / .6); if (kayit && g.ic > .6) g.kt += dt;
    if (bekle) { const k = (t * .8) % 2; h.s = k < 1 ? k * 1.5 : 0; }   // uygulamadan onay beklenirken fenerler sırayla yanar
    g.s = h.s > g.s ? Math.min(h.s, g.s + dt * 1.6) : Math.max(h.s, g.s - dt * 2.4);
    g.bay += (h.bay - g.bay) * (1 - Math.exp(-dt * 8)); g.ac = h.ac > g.ac ? Math.min(1, g.ac + dt * 1.6) : g.gir > .25 ? g.ac : Math.max(h.ac, g.ac - dt * 1.6);
    if (h.ac && g.ac > .35) g.gir = Math.min(1, g.gir + dt / 1.9); else if (!h.ac && !g.ic) g.gir = Math.max(0, g.gir - dt / 1.4);
  }
  ciz(t); M.uyarla(dt);
}, () => { kirli = true; }, kapat);

/* ── formlar ── */
const gec = () => { h.ac = 1; h.s = 1.5; kirli = true; };
function bagla() {
document.querySelectorAll("form.send").forEach((f) => f.addEventListener("submit", () => { istek = "git"; }));
document.querySelectorAll('form.via-pw, form[action$="op=link.confirm"]').forEach((f) => f.addEventListener("submit", gec));
document.querySelectorAll('.card a[href^="/auth/"]').forEach((a) => a.addEventListener("click", gec));
if (otp) {
  const e = otp.querySelector("input[name=code]"), bak = () => { const n = Math.min(6, e.value.replace(/\D/g, "").length); h.s = n ? fb(n - 1) + .12 : 0; if (n === 6) gec(); else h.ac = 0; kirli = true; };
  e.addEventListener("input", bak); bak();
}
if (kayit) {
  const e = kayit.querySelector("input[name=name]"), yaz = () => { ad = e.value.trim() || SEN; kirli = true; }, yuz = () => { const r = kayit.querySelector("input[name=avatar]:checked"), n = r && /preset:(\d+)/.exec(r.value); if (n) { giyin(HALK[0], hazir(n[1])); HALK[0].sel = degisti = performance.now() / 1000; } };
  e.addEventListener("input", yaz); yaz(); kayit.addEventListener("change", (q) => { if (q.target.name === "avatar") yuz(); }); yuz(); HALK[0].sel = degisti = -9; h.s = 1.5;
}
}
bagla();
// kart yerinde değişti: ada sürer, yalnız ne beklediği değişir
addEventListener("cubby:sayfa", () => {
  const hata = !!$(".card .err"), once = kayit; oku(); ad = SEN; h.s = 0; h.ac = kayit ? 1 : 0; if (!kayit) g.kt = 0;
  if (otp && !hata) istek = "gel"; else if (!otp && !kayit) istek = "git";
  bagla(); if (kayit && once) HALK[0].sel = degisti = -9; kirli = true;
});
window.__kapi = { h, g, kus(q) { dur = true; g.ku = q; }, get durum() { return [kusH, istek]; }, get px() { return M.px; }, tri: W_.n / 3 };
})();
