/*
 * Profil sayfasının sahnesi: herkesin kendi adası. Ağaçların ve çatının rengi addan gelir, hep aynı kalır; vitrindeki
 * amblemler kaidelerde durur, kupa dereceleri arttıkça ada büyür, dünyaların her biri arkada küçük bir adadır (açık olanın
 * yeşil ışığı göğe çıkar). Gökyüzü bakanın saatine göre gündüz, akşam ya da gece. Gizli profilde yalnız gece ve
 * ışığı yanan ev. Bilgiler sayfadaki `#adata`dan (`lib/account-pages.ts`), çizim `motor.js`ten.
 */
(() => {
"use strict";
const html = document.documentElement, cv = document.getElementById("ada"), veri = document.getElementById("adata");
if (!cv || !veri || !html.classList.contains("k3")) return;
const kapat = () => html.classList.remove("k3");
let M = null;
try { M = window.CubbyMotor && window.CubbyMotor(cv); } catch (e) { console.error("sahne", e); }
if (!M) return kapat();
const { reduce, cl, mix, u, sm, ara, hash, norm, P, LAMP, YES, lin, tik } = M, kutu = cv.parentElement, V = JSON.parse(veri.textContent), SEN = html.lang === "en" ? "You" : "Sen";

/* ── kişiye özel ── */
let tohum = 7; for (const c of V.ad_) tohum = (tohum * 31 + c.charCodeAt(0)) >>> 0;
const sec = (l, i) => l[Math.floor(hash(tohum % 9973, i, 11) * l.length) % l.length];
const AGAC = [[P.pink, P.pink2], [P.orange, P.orange2], [P.leaf, P.leaf2], [lin("#b9a2e8"), lin("#a28ad8")], [lin("#e8d06a"), lin("#d8b94e")]];
const CATI = [["#b8432f", "#a23a29"], ["#3f6fb0", "#365f98"], ["#2f8f86", "#287a72"], ["#7a55b8", "#69489f"], ["#c98a2e", "#b07826"], ["#5d6672", "#505863"]];
const cati = sec(CATI, 1), a1 = sec(AGAC, 2), a2 = sec(AGAC, 3); [P.roof, P.roof2] = cati.map(lin);

/* ── ada ── */
const { B, key, put, EK, ISIK, agac, fener, orgu, ada, ev, cicek, ocak } = M.dunya(), ATES = [3.2, .5, .8], KAIDE = [[-2.3, 6.3], [2.3, 6.3], [-4.1, 5.5], [4.1, 5.5], [-5.8, 4.2], [5.8, 4.2]];
const yuk = (x, z) => (x >= -6 && x <= 2 && z >= -8) || x < -4 || z > -4 ? 0 : cl(Math.round((-z - 4) * .6 + hash(Math.round(x / 2), Math.round(z / 2), 5 + tohum % 50) - .4), 0, 2);
ada(8.6, yuk); ev(() => -1);
agac(6, -4, yuk(6, -4), 5, 3, a1[0], a1[1], -1);
for (const [x, z] of [[-2, -2], [-2, -1], [-2, 0], [-1, 1], [-1, 2], [-1, 3], [-1, 4], [0, 5], [0, 6], [0, 7]]) EK.push([[x, .53, z], [.98, .08, .98], P.sand2, -1]);
[[2, -2], [-4, 1]].forEach(([x, z]) => ISIK.push([fener(x, 0, z, -1), [1, .55, .22], 1]));
ISIK.push([[-1.4, 2.3, -1.6], [1, .6, .26], 1]);
ocak(ATES, -1);
// bayrak: giyilen ad rengi, yoksa çatının rengi
{ const r = (V.renk && V.renk.length ? V.renk : cati).map(lin), X = -7, Z = 1; EK.push([[X, 2.9, Z], [.18, 5, .18], P.log, -1]); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) EK.push([[X + .36 + i * .5, 4.95 - j * .5, Z + Math.sin(i * 1.1) * .12], [.5, .5, .1], r[(i + j) % r.length], -1]); }
// kupa dereceleri arttıkça: bahçe, gölet, kule
if (V.boy >= 1) {
  agac(-7, -3, 0, 4, 2.2, a2[0], a2[1], -1);
  for (let x = 4; x <= 6; x++) for (let z = -1; z <= -1; z++) EK.push([[x, .55, z], [.98, .12, .98], P.dirt, -1], ...[-.3, 0, .3].map((q) => [[x + q, .95, z + q * .5], [.12, .7, .12], lin("#dcb84e"), -1]));
}
if (V.boy >= 2) for (const [x, z] of [[-6, 0], [-5, 0], [-6, -1], [-5, -1]]) { const q = B.get(key(x, 0, z)); if (q) { q.k = 2; q.col = lin("#3f86c8"); } }
if (V.boy >= 3) {
  for (let y = 1; y <= 8; y++) for (let x = 3; x <= 5; x++) for (let z = -8; z <= -6; z++) if (y === 8 ? (x + z) % 2 === 0 : x !== 4 || z !== -7) if (Math.hypot(x, z) < 9.6) put(x, y, z, hash(x, y, z) > .5 ? P.stone : P.stone2, -1, y === 6 && x === 4 && z === -6 ? 5 : 0);
  EK.push([[4, 8, -7], [.8, .8, .8], LAMP, -1, 3]);
}
cicek(yuk, () => -1, ATES);

/* vitrin: kaideler sırayla iner, amblemlerin kendisi sayfadaki çizimlerin kopyası */
const AMB = [...document.querySelectorAll(".shelf .sh-it .emb")].slice(0, 6).map((k, i) => {
  const [x, z] = KAIDE[i], b = 3.1 + i * .1; EK.push([[x, .64, z], [1.1, .28, 1.1], P.stone2, b], [[x, .98, z], [.78, .44, .78], P.stone, b + .02], [[x, 1.27, z], [1, .16, 1], P.stone2, b + .04]);
  const e = document.createElement("span"); e.className = "k-amb"; e.innerHTML = k.outerHTML.replace(/\bem(?=\d+)/g, "kem");   // çizimin kimlikleri sayfadakiyle çakışmasın
   kutu.append(e); return { e, x, z, b };
});

/* dünyalar: arkada birer küçük ada */
const YERI = [[-14, 2.5, -17], [9.5, 5.5, -30], [-24, -3, -26]];
const DUN = V.dunyalar.slice(0, 3).map((w, i) => {
  const c = YERI[i], h = [...w.ad].reduce((n, q) => (n * 31 + q.charCodeAt(0)) >>> 0, 5), s = (l, k) => l[Math.floor(hash(h % 9973, k) * l.length) % l.length], r = s(CATI, 1).map(lin), ag = s(AGAC, 2);
  ada(3.3, () => 0, c); agac(c[0] + 2, c[2] - 1, c[1], 3, 1.8, ag[0], ag[1], -1);
  for (let y = 1; y <= 2; y++) for (let x = -2; x <= 0; x++) for (let z = -2; z <= 0; z++) if (x !== -1 || z !== -1) put(c[0] + x, c[1] + y, c[2] + z, z === 0 && x === -1 ? P.door : P.plank, -1, z === 0 && x !== -1 && y === 2 && w.acik ? 5 : 6);
  for (let k = 0; k < 2; k++) for (let x = -3 + k; x <= 1 - k; x++) for (let z = -3 + k; z <= 1 - k; z++) put(c[0] + x, c[1] + 3 + k, c[2] + z, r[(x + z + 9) % 2], -1);
  if (w.acik) { EK.push([[c[0] + 1, c[1] + .8, c[2] + 1.6], [.8, .6, .8], P.stone2, -1], [[c[0] + 1, c[1] + 21, c[2] + 1.6], [.26, 40, .26], YES, 3.9, 3]); ISIK.push([[c[0] + 1, c[1] + 2, c[2] + 2], [.42, 1, .3], 1.4]); }
  const e = document.createElement("span"); e.className = "k-ad dun" + (w.acik ? " acik" : ""); e.textContent = w.ad.length > 22 ? w.ad.slice(0, 21) + "…" : w.ad; kutu.append(e); return { e, p: [c[0], c[1] + (i === 1 ? -4.4 : 6.2), c[2]] };
});
const W_ = orgu(), SON = 4.4;

/* ── insanlar ── ada sahibi, bakan kişi ve ortak arkadaşlar */
const KIM = V.gizli ? [] : [{ ad: V.ad, yuz: V.yuz, rol: 0 }, ...(V.ben ? [{ ad: SEN, yuz: V.ben, rol: 1 }] : []), ...V.ortak.slice(0, 3).map((o, i) => ({ ...o, rol: 2 + i }))];
let kirli = true;
const { HALK, giyin, saka, etiketle, ekle } = M.insanlar(cv, kutu, KIM.map((_, i) => [[.12, .16, .34], [.42, .10, .20], [.20, .42, .13], [.45, .24, .06], [.26, .12, .38]][i]), () => { kirli = true; });
KIM.forEach((k, i) => giyin(HALK[i], k.yuz));
if (KIM.length && ["Dinnerbone", "Grumm", "jeb_"].includes(V.ad)) HALK[0].saka = V.ad;   // oyundaki gibi
const SAHIP = V.ben ? [-1.2, 2.2] : [-.6, 2.6], GEL = [[0, 7.4], [1, 3.6]], OTUR = [[5, 1.2], [3.6, -1.1], [1.9, 2.1]];
const g = { s: reduce ? SON : 3, t: reduce ? 9 : 0, bak: .35 }; let fare = null;
addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") fare = e.clientX / innerWidth; });
function kisiAt(i, t) {
  const r = KIM[i].rol, d = { w: 0, kol: 0, n: reduce ? 0 : Math.sin(t * 2.2 + i * 2) * .03, son: false, ry: 0 }, el = reduce ? 0 : .85 + .12 * Math.sin(t * 11);
  if (r === 0) { d.p = [SAHIP[0], .5, SAHIP[1]]; d.ry = g.bak; d.kol = ara(g.t, 1.3, 1.6, 3.6, 4) * el; }
  else if (r === 1) {
    const k = sm(u(g.t, .6, 2.6)), [a, b] = GEL; d.p = [mix(a[0], b[0], k), .58, mix(a[1], b[1], k)]; d.w = k > 0 && k < 1 ? Math.sin(g.t * 9) * .8 : 0;
    d.ry = mix(Math.PI - .25, Math.atan2(SAHIP[0] - b[0], SAHIP[1] - b[1]) + .5, u(g.t, 2.4, 2.9)); d.kol = ara(g.t, 2.8, 3.1, 4.6, 5) * el;
  } else { const [x, z] = OTUR[r - 2]; d.p = [x, .5, z]; d.ry = Math.atan2(ATES[0] - x, ATES[2] - z) * .55 + .1; }
  saka(HALK[i], d, t); return d;
}

/* ── kare ── */
const HAVA = { gun: [["#2f6cb0", "#b4cbd6", "#5a7690"], [1.75, 1.36, 1.0], [-.55, .62, .55], .5, 0], aksam: [["#34486f", "#d48d78", "#4c4659"], [1.2, .74, .54], [-.8, .4, .55], 1, .35], gece: [["#0b1428", "#2f3d63", "#1a2236"], [.40, .48, .74], [-.45, .8, .5], 1.15, 1] };
const saatAd = () => { const h = new Date().getHours(); return V.gizli || h < 5 || h >= 20 ? "gece" : h < 7 || h >= 17 ? "aksam" : "gun"; };
let hava = saatAd(), giris = reduce ? 1 : 0;
function ciz(t) {
  const asp = M.boyut(), dik = asp < 1.25, [gok, gunR, gun, isik, gece] = HAVA[hava], sar = reduce ? 0 : 1, S = KIM.map((_, i) => ({ h: HALK[i], d: kisiAt(i, t) }));
  M.kare({
    s: g.s, t, hedef: [0, 2.6, -1.2], uz: (dik ? 37 : 33.5) + (1 - sm(giris)) * 6, yon: .2 + Math.sin(t * .2) * .035 * sar + (1 - sm(giris)) * .25, egim: .29 + Math.sin(t * .31) * .006 * sar, kay: dik ? 0 : .42, kayY: dik ? .02 : -.04,
    gun: norm(gun), gunR, gok: gok.map(lin), gece, pen: isik > .9 ? 1 : .5, perde: 0, sade: 1, ay: 4,
    L: [[[ATES[0], 1.5, ATES[2]], [1, .56, .27], V.gizli ? 0 : 4 * tik(t, 0) * isik], ...ISIK.slice(0, 7).map(([p, r, k], i) => [p, r, 3 * k * isik * (.93 + .07 * tik(t, i + 2))])],
    orgu: W_, kisiler: S, ates: [ATES, V.gizli ? 0 : 1], izler: [], duman: [[-3, 6.7, -6], 1], G: 21, gm: [0, 0, -3],
  });
  const koy = etiketle(S, (i) => KIM[i].ad, () => giris > .3);
  AMB.forEach(({ e, x, z, b }, i) => koy(e, [x, 1.5 + (reduce ? .1 : .12 + .08 * Math.sin(t * 1.6 + i)), z], g.s > b + .1));
  DUN.forEach(({ e, p }) => koy(e, p, giris > .6));
}
M.basla(cv, (dt, t) => {
  if (reduce) { if (!kirli) return; kirli = false; }
  else { giris = Math.min(1, giris + dt / 2); if (giris > .35) g.s = Math.min(SON, g.s + dt * .5); g.t += dt; g.bak += ((fare === null ? .35 : cl(.2 + (fare - .68) * 1.7, -1, .9)) - g.bak) * (1 - Math.exp(-dt * 4)); }
  ciz(t); M.uyarla(dt);
}, () => { kirli = true; }, kapat);
window.__ada = { g, V, hava: (h) => { hava = h; kirli = true; }, get px() { return M.px; }, tri: W_.n / 3 };
})();
