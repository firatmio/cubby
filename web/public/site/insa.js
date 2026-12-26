/*
 * İndirme sayfasının sahnesi: sabaha karşı boş bir ada. İndirmeye basınca ev blok blok kurulur, ateş yanar, baca
 * tüter, komşu adadaki arkadaşlar köprüden gelir. İndirmenin yüzdesi bilinmez; sahne ilerlemeyi göstermez, yalnız
 * bekleyişi doldurur. Çizim `motor.js`te; sahne açılmazsa sayfa eski görünümünde (çizim çayır) kalır.
 */
(() => {
"use strict";
const html = document.documentElement, cv = document.getElementById("insa");
if (!cv || !html.classList.contains("k3")) return;
const kapat = () => html.classList.remove("k3");
let M = null;
try { M = window.CubbyMotor && window.CubbyMotor(cv); } catch (e) { console.error("sahne", e); }
if (!M) return kapat();
const { reduce, cl, mix, u, sm, ara, hash, norm, P, LAMP, lin, tik, ton } = M, kutu = cv.parentElement, SEN = html.lang === "en" ? "You" : "Sen";

/* ── dünya ── doğuşu 3–5.5 olanlar indirmeden sonra gökten iner */
const { B, key, put, EK, ISIK, agac, fener, orgu, ada, ev, cicek, ocak } = M.dunya(), ATES = [1.4, .5, 2.6];
const yuk = (x, z) => (x >= -6 && x <= 2 && z >= -8) || x < -4 || z > -4 ? 0 : cl(Math.round((-z - 4) * .6 + hash(Math.round(x / 2), Math.round(z / 2), 5) - .4), 0, 2);
ada(8.6, yuk);
agac(6, -3, yuk(6, -3), 5, 3, P.pink, P.pink2, -1);
// evin yeri: dört kazık ve ip
for (const x of [-4, 1]) for (const z of [-7, -3]) EK.push([[x, .85, z], [.2, .8, .2], P.log, -1]);
for (const z of [-7, -3]) EK.push([[-1.5, 1.08, z], [5, .06, .06], lin("#e9e6df"), -1]);
for (const x of [-4, 1]) EK.push([[x, 1.08, -5], [.06, .06, 4], lin("#e9e6df"), -1]);
// sandık
const SAN = [-3.4, .5, .6];
EK.push([[SAN[0], .82, SAN[2]], [.86, .62, .82], P.plank, -1, 6, .2], [[SAN[0], 1.2, SAN[2]], [.9, .2, .86], P.plank2, -1, 6, .2], [[SAN[0] + .09, 1.06, SAN[2] + .43], [.14, .2, .08], lin("#d9d9d9"), -1, 0, .2]);
ev((p, x, y, z) => {
  const a = ((Math.atan2(z + 5, x + 1.5) / 6.283) + 1.25) % 1;   // duvarlar evin çevresini dolaşarak yükselir
  return p === 0 ? 3.02 + (y - 1) * .32 + a * .2 : p === 2 ? 3.98 + hash(x, z) * .05 : p === 1 ? 4.06 + y * .14 + (x + 5) * .018 : 4.56 + (y - 4) * .06;
});
for (const [x, z] of [[-2, -2], [-2, -1], [-2, 0], [-1, 1], [-1, 2], [-1, 3], [-2, 4], [-2, 5]]) EK.push([[x, .53, z], [.98, .08, .98], P.sand2, 4.7 + (z + 2) * .02]);
[[3, -2], [-5, 3], [6, 3]].forEach(([x, z], i) => { const b = 4.82 + i * .06; ISIK.push([fener(x, 0, z, b), [1, .55, .22], b]); });
ISIK.push([[-1.4, 2.3, -1.6], [1, .6, .26], 4.75]);
cicek(yuk, (i, n) => 4.85 + hash(i, n, 4) * .3, ATES); ocak(ATES, 4.7);
agac(-7, 1, 0, 4, 2.2, P.leaf, P.leaf2, 4.84);

/* arkadaşların adası ve köprü */
const C = [-11, 1, -15], LL = Math.hypot(C[0], C[2]);
ada(4, () => 0, C); agac(C[0] - 1, C[2] - 2, C[1], 4, 2.2, P.orange, P.orange2, -1);
ISIK.push([fener(C[0] + 2, C[1], C[2] - 1, -2), [1, .5, .2], -1]);
const A = [C[0] + 2.2, C[1], C[2] + 3], Z = [-6.2, 0, -5.4], KL = Math.hypot(Z[0] - A[0], Z[2] - A[2]), D = [(Z[0] - A[0]) / KL, (Z[2] - A[2]) / KL], ry0 = Math.atan2(D[0], D[1]), KB = 5;
const yol = (k) => [mix(A[0], Z[0], k), mix(A[1], Z[1], sm(k)) + .12 - Math.sin(Math.PI * k) * .35, mix(A[2], Z[2], k)], N = Math.max(5, Math.round(KL));
for (let i = 0; i < N; i++) {
  const p = yol((i + .5) / N), b = KB + i / N * .3; EK.push([[p[0], p[1] + .36, p[2]], [2, .24, KL / N * .94], i % 2 ? P.plank : P.plank2, b, 6, ry0]);
  if (i % 2) for (const q of [-1, 1]) { const x = p[0] + D[1] * q, z = p[2] - D[0] * q; EK.push([[x, p[1] + .85, z], [.16, .9, .16], P.log, b + .01, 0, ry0], [[x, p[1] + 1.4, z], [.26, .26, .26], LAMP, b + .02, 3, ry0]); }
}
const W_ = orgu(), SON = 5.5, ILK = 3.335;   // ILK: taş sırası tam oturmuş, sonraki blok daha görünmemiş

/* ── insanlar ── [0] sen, ötekiler komşu adadaki arkadaşlar */
let kirli = true;
const { HALK, giyin, hazir, saka, etiketle } = M.insanlar(cv, kutu, [[.42, .10, .20], [.12, .16, .34], [.20, .42, .13], [.45, .24, .06]], () => { kirli = true; });
[4, 2, 0, 6].forEach((n, i) => giyin(HALK[i], hazir(n)));
const SENIN = [-.6, .5, 1.5], YER = [null, [-11.6, -12.6], [-10, -13], [-12.8, -14]], OTUR = [null, [3.4, 1.8], [2.6, 4.3], [-.3, 4]], CIK = [null, 0, .7, 1.4];
const h = { s: 0 }, g = { s: 0, gel: 0, kam: 3, is: 0 };   // kam: kamera ve ışık, s'yi yumuşak izler; is: çalışıyor mu
let bas = 0, bitti = 0;
const yere = (x, z) => { let t = 0; for (const [a, b] of [[-.4, -.4], [.4, -.4], [-.4, .4], [.4, .4]]) t += yuk(Math.round(x + a), Math.round(z + b)); return t / 4 + .5; };
/** Kırık çizgi üstünde m metre: [yer, yön, bitti mi]. */
function yuru(yo, m) { for (let i = 0; i < yo.length - 1; i++) { const a = yo[i], b = yo[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]); if (m <= l) { const k = m / l; return { p: a.map((v, j) => mix(v, b[j], k)), ry: Math.atan2(b[0] - a[0], b[2] - a[2]), son: false }; } m -= l; } const a = yo[yo.length - 2], b = yo[yo.length - 1]; return { p: [...b], ry: Math.atan2(b[0] - a[0], b[2] - a[2]), son: true }; }
const YOL = YER.map((y, i) => y && [[y[0], C[1] + .5, y[1]], [A[0], A[1] + .6, A[2]], ...[.25, .5, .75].map((k) => { const p = yol(k); return [p[0], p[1] + .48, p[2]]; }), [Z[0], .6, Z[2]], [-6.1, .5, -1.5], ...(i === 3 ? [] : [[-2.6, .5, 2.6]]), ...(i === 1 ? [[.6, .5, 1]] : i === 2 ? [[0, .5, 4.6]] : []), [OTUR[i][0], .5, OTUR[i][1]]]);
const UZ = YOL.map((y) => y && y.slice(1).reduce((t, b, i) => t + Math.hypot(b[0] - y[i][0], b[2] - y[i][2]), 0));
function kisiAt(i, t) {
  const k = HALK[i], d = { w: 0, kol: 0, n: reduce ? 0 : Math.sin(t * 2.2 + i * 2) * .03, son: false }, topl = reduce ? (h.s ? 1 : 0) : u(g.gel, 11.5, 12), sen = topl * (reduce ? 0 : ara(g.gel, 11.4, 11.8, 15, 16)), hop = sen * Math.max(0, Math.sin(t * 4.4 + i * 1.7)) * .2;
  if (!i) {
    d.p = [SENIN[0], .5 + hop, SENIN[2]]; const eve = sm(g.is), f = mix(mix(.5, Math.PI + .25, eve), g.s > 4.95 ? .75 : .5, 1 - eve);
    d.ry = f; d.kol = Math.max(sen * .85, reduce ? 0 : g.is * (.32 + .22 * Math.sin(t * 9))); d.son = sen > 0;
    if (!h.s && !reduce) d.kol = Math.max(d.kol, ara(t - bas, 1, 1.3, 2.6, 3) * (.85 + .12 * Math.sin(t * 11)));
  } else {
    const m = reduce ? (h.s ? 99 : 0) : cl((g.gel - CIK[i]) * 2.5, 0, 99), r = yuru(YOL[i], m); d.p = r.p; if (m > 0 && !r.son) { d.w = Math.sin(m * 1.6); d.p[1] += Math.abs(d.w) * .1; }
    if (r.p[2] < -6.2 || r.p[0] > -6.4) d.p[1] = Math.max(d.p[1], r.p[2] > -7.5 && r.p[0] > -7 ? yere(r.p[0], r.p[2]) : -9);
    const son = Math.atan2(ATES[0] - r.p[0], ATES[2] - r.p[2]), bak = Math.atan2(SENIN[0] - r.p[0], SENIN[2] - r.p[2]); d.ry = m <= 0 ? bak : r.son ? mix(son, i === 1 ? -.3 : .4, .5) : r.ry;
    d.p[1] += r.son ? hop : 0; d.kol = r.son ? sen * .85 : m <= 0 && !reduce ? ara(g.s, 4.6 + i * .06, 4.7 + i * .06, 4.98, 5.04) * (.85 + .12 * Math.sin(t * 11 + i)) : 0; d.son = r.son && sen > 0;
  }
  saka(k, d, t); return d;
}

/* ── kare ── alacakaranlıktan sabaha */
const GOK = [[3, "#34486f", "#d48d78", "#4c4659"], [3.6, "#3d64a0", "#e8b088", "#5b5a6e"], [5.5, "#2f6cb0", "#b4cbd6", "#5a7690"]].map((r) => [r[0], ...r.slice(1).map(lin)]);
const GUNR = [[3, .95, .62, .50], [3.6, 1.7, 1.12, .74], [5.5, 1.75, 1.36, 1.0]];
let giris = reduce ? 1 : 0;
function ciz(t) {
  const asp = M.boyut(), dik = asp < 1.25, s = g.s, k = g.kam, kur = sm(u(k, 3, 3.8)), son = sm(u(k, 4.7, 5.5)), sar = reduce ? 0 : 1;
  const uz = mix(dik ? 34 : 28.5, dik ? 31 : 26.5, kur) + (1 - sm(giris)) * 5, yon = mix(.30, .16, kur) + son * .16 + Math.sin(t * .2) * .03 * sar, egim = mix(.34, .30, kur) + Math.sin(t * .31) * .006 * sar;
  const yan = (b) => b < 0 ? 1 : u(s, b, b + .1), sonuk = 1 - son * .55, S = HALK.map((k, i) => ({ h: k, d: kisiAt(i, t) }));
  M.kare({
    s, t, hedef: [-.8, 1.7, -1.6], uz, yon, egim, kay: dik ? 0 : .40, kayY: dik ? .06 : 0, gun: norm([mix(-.8, -.55, son), mix(.34, .62, son), .55]), gunR: ton(GUNR, k), gok: ton(GOK, k), gece: .35 * (1 - kur), pen: u(s, 4.72, 4.9) * sonuk, perde: 0, sade: 1,
    L: [[[ATES[0], 1.5, ATES[2]], [1, .56, .27], 4.2 * tik(t, 0) * yan(4.76) * sonuk], ...ISIK.map(([p, r, b], i) => [p, r, 3 * yan(b) * (.93 + .07 * tik(t, i + 2)) * sonuk])],
    orgu: W_, kisiler: S, ates: [ATES, u(s, 4.76, 4.9)], izler: [[yol, u(s, KB - .05, KB + .38)]], duman: [[-3, 6.7, -6], u(s, 4.85, 5.2)], G: 20, gm: [-2, 0, -3], ay: 4,
  });
  etiketle(S, (i) => i ? "" : SEN, () => true);
}

/* ── döngü ── */
function dongu(dt, t) {
  bas = bas || t;
  if (reduce) { if (!kirli) return; kirli = false; g.s = h.s; g.kam = Math.max(3, h.s); }
  else {
    giris = Math.min(1, giris + dt / 1.8);
    if (h.s > g.s) g.s = Math.min(h.s, Math.max(g.s, 3) + dt * .25);
    g.is += ((g.s < h.s && g.s < 4.9 ? 1 : 0) - g.is) * (1 - Math.exp(-dt * 6)); g.kam += (Math.max(3, g.s) - g.kam) * (1 - Math.exp(-dt * 2.2));
    if (g.s > KB + .32) g.gel += dt;
  }
  ciz(t); M.uyarla(dt);
}
/* indirme başlayınca kurulur; düğmenin üstüne gelince ilk taş sırası dizilir ve öyle kalır */
const kur = () => { h.s = SON; kirli = true; };
document.querySelectorAll("[data-indir]").forEach((a) => {
  a.addEventListener("click", kur);
  a.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse" && h.s < ILK) { h.s = ILK; kirli = true; } });
});
if (document.querySelector(".dlcard .indi, .dlcard.indi")) kur();
document.addEventListener("cubby:gonder", kur);   // telefonda indirme yok: bağlantı bilgisayara gönderilince kurulur
M.basla(cv, dongu, () => { kirli = true; }, kapat);
window.__insa = { h, g, kur, git: (v, e = 0) => { h.s = g.s = v; g.kam = Math.max(3, v); g.gel = e; kirli = true; }, get px() { return M.px; }, tri: W_.n / 3 };
})();
