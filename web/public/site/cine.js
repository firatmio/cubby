/*
 * Ana sayfanın kaydırılan açılışı: dört arkadaş, dört ada; kaydırdıkça dünya kurulur, kod köprü olur, herkes
 * aynı ateşin başında buluşur; gece shader gelir, sunucu kasar ve düzelir, ertesi gün herkes geri döner.
 * Kütüphane yok: düz WebGL2. Tek değişken `s` (0–SON, kaydırma); aynı `s` hep
 * aynı kareyi verir, geri kaydırınca geri oynar. WebGL2 yoksa sayfa düz metin hâliyle kalır.
 */
(() => {
"use strict";
const root = document.getElementById("cine"), cv = document.getElementById("cine-c");
if (!root || !cv) return;
const M = window.CubbyMotor && window.CubbyMotor(cv);
if (!M) return;
const { reduce, cl, mix, u, sm, smr, ara, hash, lin, norm, P, LAMP, ton, tik, giydir, ekran } = M;
const SON = 10.6;

/* ── dünya ── */
const { B, key, put, EK, ISIK, agac, fener, orgu } = M.dunya();
const R0 = 10.7, inHouse = (x, z) => x >= -9 && x <= 0 && z >= -8 && z <= 0;
const hAt = (x, z) => inHouse(x, z) ? 0 : cl(Math.round((-z - 5) * .62 + (hash(Math.round(x / 2), Math.round(z / 2), 5) - .4) * 1.1), 0, 3);
for (let x = -13; x <= 13; x++) for (let z = -13; z <= 13; z++) {
  const d = Math.hypot(x * .94, z) + (hash(x, z) - .5) * 1.3;
  if (d > R0) continue;
  const h = hAt(x, z), ilk = d < 4.1, dep = 1 + Math.floor((R0 - d) * .7 + hash(x, z, 2) * 1.8), dep0 = 1 + Math.floor((4.1 - d) * .8 + hash(x, z, 3) * 1.4);
  const b0 = 2.3 + (d - 4) / 7 * .5 + hash(x, z, 4) * .07;
  for (let y = h; y >= -Math.min(dep, 7); y--) {
    const top = y === h, b = ilk && y >= -dep0 ? -1 : (ilk ? 2.3 + -y * .03 : b0 - y * .012);
    put(x, y, z, top ? P.grass : h - y < 2 + hash(x, y, z) * 1.6 ? P.dirt : hash(x, y, z) > .5 ? P.stone : P.stone2, b, top ? 1 : 0);
  }
}
// gölet
for (const [x, z] of [[-5, 6], [-4, 6], [-3, 6], [-5, 7], [-4, 7], [-3, 7], [-2, 7], [-4, 8], [-3, 8], [-6, 6]]) if (B.has(key(x, 0, z))) { B.get(key(x, 0, z)).col = P.water; B.get(key(x, 0, z)).k = 2; }
// ev
{
  const X0 = -8, X1 = -3, Z0 = -7, Z1 = -2, bt = (y) => 2.86 + y * .055 + hash(y, X0) * .03;
  for (let y = 1; y <= 3; y++) for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) {
    if (x > X0 && x < X1 && z > Z0 && z < Z1) continue;
    const kose = (x === X0 || x === X1) && (z === Z0 || z === Z1), b = bt(y) + hash(x, y, z) * .05;
    const kapi = z === Z1 && x === -6 && y < 3, pen = y === 2 && ((z === Z1 && x === -4) || (x === X1 && (z === -4 || z === -5)));
    put(x, y, z, kapi ? P.door : kose ? P.log : y === 1 ? P.stone : P.plank, b, pen ? 5 : kose || y === 1 ? 0 : 6);
  }
  for (let i = 0; i <= 3; i++) for (let x = X0 - 1; x <= X1 + 1; x++) for (const z of i === 3 ? [-5, -4] : [Z0 - 1 + i, Z1 + 1 - i]) put(x, 3 + i, z, (x + i) % 2 ? P.roof : P.roof2, 3.08 + i * .05 + (x - X0) * .012);
  for (const x of [X0, X1]) for (let i = 1; i < 3; i++) for (let z = Z0 + i; z <= Z1 - i; z++) put(x, 3 + i, z, P.plank2, 3.06 + i * .04, 6);
  for (let y = 4; y <= 7; y++) put(-7, y, -6, P.stone2, 3.2 + y * .012);
}
agac(6, -4, 0, 5, 3.4, P.pink, P.pink2, 3.02); agac(5, -9, hAt(5, -9), 4, 2.6, P.leaf, P.leaf2, 2.96); agac(-8, 6, 0, 4, 2.2, P.leaf, P.leaf2, 3.05); agac(-3, -10, hAt(-3, -10), 4, 2.3, P.leaf2, P.leaf, 3.0);
// çiçekler, patika
["#ffd75e", "#ffffff", "#ff7d6b", "#c79bff"].map(lin).forEach((c, i) => { for (let n = 0; n < 9; n++) { const x = Math.round((hash(i, n) - .5) * 17), z = Math.round((hash(n, i, 3) - .45) * 15), q = B.get(key(x, hAt(x, z), z)); if (!q || q.k !== 1 || B.has(key(x, q.y + 1, z)) || Math.hypot(x - 1, z - 1.5) < 3.4) continue; const b = 3.2 + hash(n, i, 9) * .2; EK.push([[x, q.y + .68, z], [.1, .36, .1], P.leaf, b], [[x, q.y + .92, z], [.3, .24, .3], c, b + .02]); } });
for (const [x, z] of [[-6, -1], [-6, 0], [-5, 1], [-4, 1], [-3, 2], [-2, 2], [-5, 0]]) { const q = B.get(key(x, 0, z)); if (q && q.b > 0) { q.col = P.sand2; q.k = 0; } }
// fenerler
[[-1.6, 0, -2.4, 3.3], [7.5, 0, 2.4, 3.34], [-7.5, 0, 4.6, 3.38]].forEach(([x, y, z, b]) => ISIK.push([fener(Math.round(x), y, Math.round(z), b), [1, .55, .22], b]));
ISIK.push([[-3.6, 2.3, -.9], [1, .6, .26], 3.42]);

/* arkadaş adaları */
const ADA = [
  { c: [-24, 3, 6], top: P.snow, alt: P.stone, k: 7, yuz: 2, otur: [-1.3, -.2], t: 4.28, kop: 3.98, git: 8.86, don: 9.74 },
  { c: [24, -1, -4], top: P.sand, alt: P.sand2, k: 7, yuz: 4, otur: [3.4, 1.7], t: 5.32, kop: 5.0, git: 8.9, don: 9.7 },
  { c: [6, 5, -31], top: P.moss, alt: P.mud, k: 7, yuz: 6, otur: [2.2, -.9], t: 5.38, kop: 4.08, git: 8.94, don: 9.78 },
];
ADA.forEach((a, n) => {
  const [cx, cy, cz] = a.c, r = 4.2;
  for (let x = -6; x <= 6; x++) for (let z = -6; z <= 6; z++) {
    const d = Math.hypot(x, z) + (hash(x + cx, z + cz) - .5) * 1.2; if (d > r) continue;
    for (let y = 0; y >= -1 - Math.floor((r - d) * 1 + hash(x, z, cx) * 1.5); y--) put(cx + x, cy + y, cz + z, y === 0 ? a.top : y > -2 ? a.alt : hash(x, y, z) > .5 ? P.stone : P.stone2, -1);
  }
  if (n === 0) { for (let y = 1; y <= 6; y++) { const R = y < 2 ? 0 : [0, 0, 2, 1, 2, 1, 0][y]; for (let i = -R; i <= R; i++) for (let k = -R; k <= R; k++) if (Math.abs(i) + Math.abs(k) <= R) put(cx - 2 + i, cy + y, cz - 2 + k, y === 6 || hash(i, y, k) > .7 ? P.snow : i || k ? P.pine : P.log, -1); } }
  if (n === 1) { for (let y = 1; y <= 3; y++) put(cx + 2, cy + y, cz - 2, P.cactus, -1); put(cx + 3, cy + 2, cz - 2, P.cactus, -1); put(cx + 3, cy + 3, cz - 2, P.cactus, -1); put(cx - 2, cy + 1, cz - 3, P.cactus, -1); }
  if (n === 2) agac(cx + 2, cz - 1, cy, 4, 2.6, P.orange, P.orange2, -1);
  ISIK.push([fener(cx + (n === 1 ? -1 : 1), cy, cz + (n === 2 ? 2 : 1), -1), [1, .5, .2], -1]);
  // köprü: ada merkezinden bizim adanın kıyısına
  const L = Math.hypot(cx, cz), dx = cx / L, dz = cz / L, A = [dx * 9.4, 0, dz * 9.4], Z = [cx - dx * 3.2, cy, cz - dz * 3.2]; A[1] = hAt(Math.round(A[0]), Math.round(A[2]));
  const N = Math.round(Math.hypot(Z[0] - A[0], Z[2] - A[2])), ry = Math.atan2(dx, dz);
  a.yol = (k) => [mix(A[0], Z[0], k), mix(A[1], Z[1], sm(k)) + .12 - Math.sin(Math.PI * k) * 1.1, mix(A[2], Z[2], k)]; a.A = A; a.Z = Z; a.b = a.kop;
  for (let i = 0; i <= N; i++) {
    const k = i / N, p = a.yol(k), b = a.b + k * .34;
    EK.push([[p[0], p[1] + .36, p[2]], [2.3, .24, .94], i % 2 ? P.plank : P.plank2, b, 6, ry]);
    if (i % 3 === 1) for (const q of [-1, 1]) { const x = p[0] + dz * q * 1.12, z = p[2] - dx * q * 1.12; EK.push([[x, p[1] + .85, z], [.16, .9, .16], P.log, b + .02, 0, ry], [[x, p[1] + 1.4, z], [.28, .28, .28], LAMP, b + .04, 3, ry]); }
  }
});
// Hızlandırıcı'dan sonra dünya genişler: köprülerin yolu açık kalır, çevresi dolar
{
  const eski = new Set([...B.values()].map((q) => q.x + "," + q.z)), yol = (x, z) => ADA.some((a) => { const [cx, , cz] = a.c, L = Math.hypot(cx, cz), k = (x * cx + z * cz) / L; return k > 0 && Math.abs(x * cz - z * cx) / L < 2.7; });
  for (let x = -18; x <= 18; x++) for (let z = -17; z <= 17; z++) {
    const d = Math.hypot(x * .94, z) + (hash(x, z, 6) - .5) * 1.8; if (d > 15.6 || eski.has(x + "," + z) || yol(x, z)) continue;
    const h = hAt(x, z), dep = 1 + Math.floor((15.6 - d) * .5 + hash(x, z, 8) * 1.8), a = (Math.atan2(z, x) / 6.283 + 1) % 1, b = 8.14 + a * .28 + (d - 10) * .012;
    for (let y = h; y >= -Math.min(dep, 5); y--) put(x, y, z, y === h ? P.grass : h - y < 2 ? P.dirt : hash(x, y, z) > .5 ? P.stone : P.stone2, b + (h - y) * .006, y === h ? 1 : 0);
  }
  for (const [x, z, r, A, A2] of [[11, 7, 2.5, P.pink2, P.pink], [-12, -5, 2.6, P.leaf, P.leaf2], [12, -9, 2.4, P.leaf2, P.leaf]]) if (B.has(key(x, hAt(x, z), z))) agac(x, z, hAt(x, z), 4, r, A, A2, 8.36);
}
// ateşin yeri
const ATES = [1, .5, 1.5];
[0, 1.05, 2.1].forEach((r) => EK.push([[ATES[0], .64, ATES[2]], [1.15, .22, .24], P.log, -1, 0, r]));
for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; EK.push([[ATES[0] + Math.cos(a) * .85, .6, ATES[2] + Math.sin(a) * .85], [.34, .26, .34], P.stone2, -1, 0, a]); }
const W_ = orgu();

/* ── insanlar ── */
const HALK = [0, 2, 4, 6].map((n) => ({ n, parts: null }));
const UST = [[.20, .42, .13], [.12, .16, .34], [.42, .10, .20], [.05, .22, .22]];
HALK.forEach((k) => { const i = new Image(); i.onload = () => { k.parts = giydir(i, UST[HALK.indexOf(k)]); kirli = true; }; i.src = "/heads/preset-" + k.n + ".png"; });
const yere = (x, z) => hAt(Math.round(x), Math.round(z)) + .5;
/** Bir kişinin o andaki yeri: [yer, yön, yürüyüş fazı, kol] */
function kisiAt(i, s, t) {
  const nefes = reduce ? 0 : Math.sin(t * 2.2 + i * 2) * .03, son = Math.max(ara(s, 5.92, 6, 6.3, 6.42), u(s, 10.24, 10.32)), yuz = Math.max(ara(s, 5.94, 6.06, 6.4, 6.6), sm(u(s, 10.22, 10.34))), kon = (L) => Math.max(0, ...L.map(([a, b]) => Math.sin(Math.PI * u(s, a, b)))), hop = reduce ? 0 : son * Math.max(0, Math.sin(t * 4.4 + i * 1.7)) * .22;
  if (!i) { const el = Math.sin(Math.PI * u(s, 2.14, 2.42)) + Math.sin(Math.PI * u(s, 3.62, 4.05)) + kon([[6.94, 7.24], [8.1, 8.36]]); return { p: [-1.2, .5 + hop, 2.6], ry: mix(mix(mix(.12, -.3, sm(u(s, 1.9, 2.15))), 1.9, sm(u(s, 4.2, 4.4))), .3, yuz), w: 0, kol: Math.max(el, son * .8), n: nefes, son: son > 0 }; }
  const a = ADA[i - 1], gd = s >= a.git && s < a.don - .1, q = gd ? 1 - u(s, a.git, a.git + .4) : s >= a.don - .1 ? u(s, a.don, a.don + .46) : u(s, a.t, a.t + .52), c0 = [a.c[0], a.c[1] + .5, a.c[2]], S = [a.otur[0], 0, a.otur[1]];
  const l0 = 3.2, l1 = Math.hypot(a.Z[0] - a.A[0], a.Z[2] - a.A[2]), l2 = Math.hypot(a.A[0] - S[0], a.A[2] - S[2]), L = l0 + l1 + l2, d = mix(q, sm(q), .5) * L;
  let p, dir;
  if (d < l0) { const k = d / l0; p = [mix(c0[0], a.Z[0], k), c0[1], mix(c0[2], a.Z[2], k)]; dir = [a.A[0] - a.Z[0], a.A[2] - a.Z[2]]; }
  else if (d < l0 + l1) { const y = a.yol(1 - (d - l0) / l1); p = [y[0], y[1] + .48, y[2]]; dir = [a.A[0] - a.Z[0], a.A[2] - a.Z[2]]; }
  else { const k = (d - l0 - l1) / l2, x = mix(a.A[0], S[0], k), z = mix(a.A[2], S[2], k), f = .5; p = [x, (yere(x - f * .5, z) + yere(x + f * .5, z) + yere(x, z - f) + yere(x, z + f)) / 4, z]; dir = [S[0] - a.A[0], S[2] - a.A[2]]; }
  if (gd) dir = dir.map((v) => -v);
  const yur = q > 0 && q < 1, ev = [.5, .3, .1][i - 1]; let ry = Math.atan2(dir[0], dir[1]);
  if (q === 0) ry = ev; else if (q > .93) { const h = Math.atan2(ATES[0] - S[0], ATES[2] - S[2]); let df = h - ry; df = Math.atan2(Math.sin(df), Math.cos(df)); ry += df * sm(u(q, .93, 1)); }
  ry += Math.atan2(Math.sin(.22 - ry), Math.cos(.22 - ry)) * yuz * .85;
  // 22:15: Eto ile Arda ateşin çevresinde koşar; sunucu kasınca takıla takıla
  const kos = i === 2 ? 0 : ara(s, 7.5, 7.66, 8.6, 8.74); let kf = 0;
  if (kos > 0) { const w = (reduce ? .8 : t * 1.15) + (i === 1 ? 0 : 3.1), h = [ATES[0] + Math.sin(w) * 3.5, ATES[2] + Math.cos(w) * 3.5]; p = [mix(p[0], h[0], kos), .5, mix(p[2], h[1], kos)]; ry = mix(Math.atan2(Math.sin(ry), Math.cos(ry)), w % 6.2832 + 1.5708, kos); kf = Math.sin(w * 7) * kos; p[1] += Math.abs(kf) * .12; }
  p[1] += yur ? Math.abs(Math.sin(d * 1.5)) * .10 : hop;
  return { p, ry, w: yur ? Math.sin(d * 1.5) : kf, kol: Math.max(son * .9, q === 0 ? Math.sin(Math.PI * u(s, [1.15, 1.42, 1.68][i - 1], [1.4, 1.66, 1.94][i - 1])) * .9 : 0, kon([[[4.44, 4.7], [7.62, 7.9]], [[4.86, 5.1], [9.42, 9.66]], [[6.5, 6.8]]][i - 1]) * .8), n: nefes, son: son > 0 };
}

/* ── kamera ── [s, hedef xyz, uzaklık, yön, eğim, sağa kaydırma] */
const KAM = [
  [0, 0, 1.5, 1, 17.5, -.20, .16, .44], [.7, 0, 1.4, .6, 20, -.16, .2, .42], [1.18, 0, .4, -8, 70, .0, .21, 0], [1.95, 0, .4, -8, 65, -.05, .19, 0],
  [2.3, -.2, 1.2, 1, 21, -.42, .3, .28], [2.75, -.6, 1, -1, 34, -.12, .42, .36], [3.42, -.8, 1.8, -1, 34, .42, .33, .36], [3.78, 0, 3.6, 0, 30, .06, .22, 0],
  [4.08, 0, 1.4, -5, 56, .0, .34, 0], [4.46, -5, 1.4, 1, 34, -.12, .3, 0],
  [4.88, 23.6, 1, -3.6, 17, .5, .2, .36], [5.24, 23, 1, -3.6, 18.5, .42, .2, .36], [5.66, 3, 1.4, -3, 48, .16, .36, 0], [6.04, .6, 1.5, .6, 19.5, .30, .24, 0], [6.38, .6, 1.6, .6, 18.5, .22, .22, 0],
  [6.86, .4, 3.4, -1, 32, .02, .08, 0], [7.42, .4, 3.4, -1, 33, -.12, .08, 0], [7.74, .8, 1, 1.2, 22, -.34, .36, .22], [8.1, .8, 1, 1.2, 24, -.26, .4, .34], [8.56, 0, .4, 0, 50, .1, .46, .36],
  [9.06, 0, .6, -4, 64, .06, .26, 0], [9.4, 23.6, 1, -3.6, 17, .5, .2, .36], [9.7, 23, 1, -3.6, 18.5, .42, .2, .36], [10.14, 0, 1, -3, 54, .1, .32, 0], [10.6, .4, 2.1, 0, 33, .2, .2, .22],
];
function kamera(s) { let i = 0; while (i < KAM.length - 2 && s > KAM[i + 1][0]) i++; const a = KAM[i], b = KAM[i + 1], k = smr(u(s, a[0], b[0])); return a.map((v, j) => j === 4 ? Math.exp(mix(Math.log(v), Math.log(b[j]), k)) : mix(v, b[j], k)); }
const GOK = [[0, "#3a4566", "#dc9168", "#51424f"], [1.4, "#2a3452", "#b37a78", "#3b3a4c"], [2.4, "#1d2740", "#63607e", "#272c3d"], [3.5, "#131b2e", "#3d4c69", "#1b2230"], [6.3, "#0f1727", "#374862", "#171e2b"], [6.8, "#0a101d", "#253450", "#101622"], [8.7, "#0a101d", "#253450", "#101622"], [9.0, "#33456b", "#d58d76", "#4b4458"], [9.36, "#2f6cb0", "#9dbdd2", "#54708c"], [10.1, "#2f6cb0", "#a9bcc4", "#54708c"], [10.6, "#3a6ca6", "#dca874", "#5d6a80"]].map((r) => [r[0], ...r.slice(1).map(lin)]);
const GUNR = [[0, 1.75, 1.08, .74], [1.4, 1.15, .66, .56], [2.6, .50, .56, .82], [6.3, .42, .52, .82], [6.8, .26, .34, .58], [8.7, .26, .34, .58], [9.0, 1.2, .74, .5], [9.36, 1.3, 1.1, .84], [10.6, 1.6, 1.16, .76]];

/* ── kare ── */
let dar = false;
function ciz(s, t) {
  // kasma: sahnenin zamanı saniyede üç kareye düşer
  if (s > 7.72 && s < 8.16 && !reduce) t = Math.floor(t * 3) / 3;
  const gun_ = sm(u(s, 8.86, 9.34)), perde = u(s, 7, 7.34) * 1.04, sade = 1 - sm(u(s, 6.42, 6.8));
  const asp = M.boyut(); dar = asp < 1;
  let [, tx, ty, tz, uz, yon, egim, kay] = kamera(s); const sar = reduce ? 0 : 1; yon += Math.sin(t * .23) * .018 * sar; egim += Math.sin(t * .31) * .006 * sar;
  if (dar) yon += .42 * (1 - sm(u(s, .6, 1.15)));   // dar ekranda arkadaki ada yazının altına girmesin
  uz *= asp < 1.5 ? mix(1, 1.9, u(1.5 - asp, 0, 1.05)) : 1; if (asp < 1.2) kay *= u(asp, .9, 1.2);
  const kayY = dar ? mix(-.40, -.2, sm(u(s, .5, 1.1))) - .32 * (ara(s, 4.7, 4.9, 5.44, 5.6) + ara(s, 7.96, 8.2, 8.84, 9) + ara(s, 9.2, 9.4, 9.8, 9.96)) + .5 * ara(s, 6.6, 6.95, 7.44, 7.7) + .62 * sm(u(s, 10.02, 10.3)) : 0;
  const gun = norm([mix(mix(-.75, -.5, u(s, 1, 3)), mix(.7, -.55, u(s, 8.9, 10.2)), gun_), mix(mix(.42, .8, u(s, 1, 3)), .62, gun_), mix(mix(.30, .45, u(s, 1, 3)), .5, gun_)]);
  const K = HALK.map((h, i) => ({ h, d: kisiAt(i, s, t) }));
  const L = [[[ATES[0], 1.5, ATES[2]], [1, .56, .27], 4.6 * tik(t, 0) * (1 - gun_ * .5)], ...ISIK.map(([p, r, b], i) => [p, r, 3.6 * (b < 0 ? 1 : u(s, b, b + .1)) * (.93 + .07 * tik(t, i + 2)) * (1 - gun_ * .93)])];
  M.kare({ s, t, hedef: [tx, ty, tz], uz, yon, egim, kay, kayY, gun, gunR: ton(GUNR, s), gok: ton(GOK, s), gece: sm(u(s, .5, 3)) * (1 - gun_), pen: u(s, 3.36, 3.5) * (1 - gun_ * .85), perde, sade, L, orgu: W_, kisiler: K, ates: [ATES, 1], izler: ADA.map((a) => [a.yol, u(s, a.b, a.b + .36)]) });
  yazilar(s, K);
}


/* ── yazılar ── HTML öğeleri; data-a/data-b aralığında görünür, data-at sahnedeki bir noktaya bağlanır */
const CAP = [...root.querySelectorAll("[data-a]")].map((el) => ({ el, a: +el.dataset.a, b: +el.dataset.b, at: el.dataset.at, on: null })), saat = root.querySelector("[data-clock]"), ADIM = [...root.querySelectorAll("[data-step]")], cubuk = root.querySelector("[data-prog]"), KOD = [...root.querySelectorAll("[data-tile]")];
function yazilar(s, K) {
  const w = root.clientWidth, h = cv.clientHeight;
  for (const c of CAP) {
    // dar ekranda ilk üç baloncuk üst üste binmesin: sırayla
    const son = dar && c.a > 1.1 && c.a < 1.6 && c.at ? c.a + .26 : c.b, on = s >= c.a && s < son; if (on !== c.on) { c.on = on; c.el.classList.toggle("on", on); c.el.inert = !on; }
    if (c.at && on) { const q = c.at === "kod" ? [0, 6.2, 0] : [...K[+c.at].d.p]; if (c.at !== "kod") q[1] += 2.35; const [x, y] = ekran(q), ic = c.el.firstElementChild, bw = ic.offsetWidth / 2 + 14; c.el.style.transform = "translate(" + cl((x * .5 + .5) * w, bw, w - bw).toFixed(1) + "px," + cl((.5 - y * .5) * h, ic.offsetHeight + 78, h - 20).toFixed(1) + "px)"; }
  }
  if (saat) { const y = s < 2.15 ? "19:40" : s < 3.6 ? "19:42" : s < 4.74 ? "19:45" : s < 6.44 ? "19:47" : s < 7.5 ? "20:30" : s < 8.86 ? "22:15" : saat.dataset.clock; if (saat.textContent !== y) saat.textContent = y; }
  ADIM.forEach((e, i) => e.classList.toggle("ok", s > [2.72, 3.05, 3.38][i])); if (cubuk) cubuk.style.transform = "scaleX(" + u(s, 2.3, 3.4).toFixed(3) + ")";
  KOD.forEach((e, i) => { const k = 1 - (1 - u(s, 3.6 + i * .025, 3.7 + i * .025)) ** 3, g = sm(u(s, 3.94 + i * .008, 4.06 + i * .008)); e.style.opacity = (k * (1 - g)).toFixed(3); e.style.transform = "translateY(" + ((1 - k) * 60 + g * 40).toFixed(1) + "px) scale(" + (mix(.5, 1, k) * (1 - g * .7)).toFixed(3) + ")"; });
}

/* ── döngü ── */
let hedef = 0, simdi = null, gor = true, kirli = true, once = 0, sabit = null;
const oku = () => { const r = root.getBoundingClientRect(); hedef = cl(-r.top / Math.max(1, r.height - innerHeight)) * SON; };
const DUR = [0, 1.75, 3.45, 3.86, 5.16, 6.1, 7.42, 8.6, 9.56, 10.6];         // hareket azaltılmışsa yalnız durak kareleri
function dongu(ms) {
  if (!gor) { once = 0; return; }
  requestAnimationFrame(dongu); oku(); const dt = once ? Math.min(.1, (ms - once) / 1000) : .016; once = ms;
  let g = sabit ?? hedef; if (reduce) g = DUR.reduce((a, b) => Math.abs(b - g) < Math.abs(a - g) ? b : a);
  const eski = simdi; simdi = simdi === null || reduce || sabit !== null ? g : simdi + (g - simdi) * (1 - Math.exp(-dt * 7)); if (Math.abs(g - simdi) < .0004) simdi = g;
  if (reduce && eski === simdi && !kirli) return; kirli = false;
  ciz(simdi, ms / 1000);
  M.uyarla(dt);
}
root.classList.add("cine-on"); document.documentElement.classList.add("has-cine");
new IntersectionObserver((e) => { const g = e[0].isIntersecting; if (g && !gor) { gor = true; requestAnimationFrame(dongu); } else gor = g; }).observe(root);
cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); gor = false; root.classList.remove("cine-on"); document.documentElement.classList.remove("has-cine"); });
addEventListener("resize", () => { kirli = true; });
requestAnimationFrame(dongu);
window.__cine = { set: (v) => { sabit = v; kirli = true; }, get s() { return simdi; }, tri: (W_.n / 3) | 0, get px() { return M.px; } };
})();
