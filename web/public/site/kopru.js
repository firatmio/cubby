/*
 * Davet ve Katıl sayfalarının sahnesi: önde sen, karşıda dünyayı açanın adası. Kodun her karakteri köprüye bir
 * parça ekler; davet bulununca karşısı aydınlanır, "Cubby'de aç" deyince köprüden geçilir. Dünya kapalıysa
 * ışıklar sönük, açan yatağında uyur. Kod senin dünyanınsa (`ben`) öndeki ada boşalır, kamera eve gider: evindesin,
 * "Cubby'de aç" deyince ışıklar yanar. Çizim `motor.js`te; sahne açılmazsa sayfa eski görünümünde kalır.
 *
 * Bağlantılar: davet sayfası `#kdata` JSON'u ve `#open`; Katıl sayfası `#join` üstündeki "kod" olayı ve `#jopen`.
 */
(() => {
"use strict";
const html = document.documentElement, cv = document.getElementById("kopru");
if (!cv || !html.classList.contains("k3")) return;
const kapat = () => html.classList.remove("k3");
let M = null;
try { M = window.CubbyMotor && window.CubbyMotor(cv); } catch (e) { console.error("sahne", e); }
if (!M) return kapat();
const { reduce, cl, mix, u, sm, ara, hash, mul, norm, model, P, LAMP, lin, tik } = M;
const kutu = cv.parentElement, en = html.lang === "en", SEN = en ? "You" : "Sen";

/* ── dünya ── karşı ada ortada, seninki önde solda */
const { B, key, put, EK, ISIK, agac, fener, orgu, ada, ev, cicek, ocak } = M.dunya();
const EV = (x, z) => x >= -5 && x <= 2 && z >= -8 && z <= -1, yuk = (x, z) => EV(x, z) || z > -4 ? 0 : cl(Math.round((-z - 4) * .6 + hash(Math.round(x / 2), Math.round(z / 2), 5) - .4), 0, 2);
const ATES = [1, .5, 2.5];
ada(8.4, yuk); ev(() => -1);
agac(5, -4, yuk(5, -4), 5, 3, P.pink, P.pink2, -1); agac(-7, -2, 0, 4, 2.2, P.leaf, P.leaf2, -1); agac(3, -8, yuk(3, -8), 4, 2.2, P.leaf2, P.leaf, -1);
for (const [x, z] of [[-2, -2], [-2, -1], [-3, 0], [-3, 1], [-3, 2], [-3, 3], [-3, 4]]) { const q = B.get(key(x, 0, z)); if (q) { q.col = P.sand2; q.k = 0; } }
cicek(yuk, () => -1, ATES);
for (const [x, z] of [[3, -2], [-5, 3], [6, 3]]) ISIK.push([fener(x, 0, z, -1), [1, .55, .22], 0]);
ISIK.push([[-1.4, 2.3, -1.6], [1, .6, .26], 0]);
ocak(ATES, -1);
// yatak
const YAT = [4.6, .5, .4], KIRMIZI = lin("#b3332e"), BEYAZ = lin("#e9e6df");
EK.push([[YAT[0], .72, YAT[2]], [1.15, .3, 2.3], P.plank2, -1, 6], [[YAT[0], .95, YAT[2] + .3], [1.12, .2, 1.7], KIRMIZI, -1], [[YAT[0], .97, YAT[2] - .85], [1.0, .24, .56], BEYAZ, -1]);

/* senin adan ve köprü */
const C = [-9.5, -1, 16.5], LL = Math.hypot(C[0], C[2]), D = [-C[0] / LL, -C[2] / LL];
for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) {
  const d = Math.hypot(x, z) + (hash(x + 40, z + 9) - .5) * 1.1; if (d > 3.6) continue;
  const X = Math.round(C[0]) + x, Z = Math.round(C[2]) + z; for (let y = 0; y >= -1 - Math.floor((3.6 - d) + hash(x, z, 7) * 1.4); y--) put(X, C[1] + y, Z, y === 0 ? P.grass : y > -2 ? P.dirt : hash(x, y, z) > .5 ? P.stone : P.stone2, -2, y === 0 ? 1 : 0);
}
{ const f = fener(Math.round(C[0]) - 2, C[1], Math.round(C[2]) - 1, -2); ISIK.push([f, [1, .52, .2], 1]); }
const A = [C[0] + D[0] * 3, C[1], C[2] + D[1] * 3], Z = [-D[0] * 7.6, 0, -D[1] * 7.6], KL = Math.hypot(Z[0] - A[0], Z[2] - A[2]), ry0 = Math.atan2(D[0], D[1]);
const yol = (k) => [mix(A[0], Z[0], k), mix(A[1], Z[1], sm(k)) + .12 - Math.sin(Math.PI * k) * .6, mix(A[2], Z[2], k)];
/** n karakter yazılınca köprünün vardığı yer: tam n parça yerinde, sonraki hiç yok. */
const PAY = .16, yer = (n) => n * PAY;
for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
  const p = yol((i * 2 + j + .5) / 12), b = .02 + i * PAY + j * .025;
  EK.push([[p[0], p[1] + .36, p[2]], [2.3, .24, KL / 12 * .94], (i + j) % 2 ? P.plank : P.plank2, b, 6, ry0]);
  if (!j) for (const q of [-1, 1]) { const x = p[0] + D[1] * q * 1.12, z = p[2] - D[0] * q * 1.12; EK.push([[x, p[1] + .85, z], [.16, .9, .16], P.log, b + .01, 0, ry0], [[x, p[1] + 1.4, z], [.28, .28, .28], LAMP, b + .025, 3, ry0]); }
}
const W_ = orgu();

/* ── insanlar ── [0] sen, [1] açan, ötekiler içeridekiler */
const UST = [[.42, .10, .20], [.20, .42, .13], [.12, .16, .34], [.45, .24, .06], [.26, .12, .38]];   // skin yalnız kafaysa gövde
const { HALK, giyin, hazir, saka, etiketle: etiket, ekle } = M.insanlar(cv, kutu, UST, () => { kirli = true; });
const YERLER = [null, [-.1, .5, .5], [3.3, 2.3, -1.5], [2.3, .6, -.7], [.9, 4.7, 3.1]], SENIN = [-1.6, 3.9];
const ACAN = UST[1], BEN = kutu.dataset.ben || "/heads/preset-4.png";
const sira = (ad) => { let n = 0; for (const c of ad || "") n = (n * 31 + c.charCodeAt(0)) >>> 0; return [0, 1, 2, 3, 5, 6, 7][n % 7]; };

/* ── durum ── h: hedef, g: o anki */
const h = { s: 0, isik: 0, halk: 0, git: 0, ev: 0 }, g = { s: 0, isik: 0, halk: 0, git: 0, gel: 0 };
let dunyasi = null, iz = 1, kirli = true, sars = 0;
/** Karşıdaki dünya: {host, yuz, acik: true | false | null, n, ben}; null: henüz bilinmiyor. */
function karsi(v) {
  dunyasi = v; kirli = true; h.halk = v ? 1 : 0; h.ev = v && v.ben ? 1 : 0; h.isik = !v ? 0 : v.acik === false ? (v.ben ? .3 : .06) : v.acik ? 1 : .6;
  if (!v) { h.git = 0; return; }
  const p = +(/preset-(\d)/.exec(v.yuz || "") || [])[1] || (/preset-0/.test(v.yuz || "") ? 0 : sira(v.host)); const ust = v.ben ? UST[0] : ACAN; if (UST[1] !== ust) { UST[1] = ust; HALK[1].url = ""; } giyin(HALK[1], v.ben ? v.yuz || BEN : v.yuz || hazir(p));
  [0, 1, 2, 3, 5, 6, 7].filter((n) => n !== p).slice(0, 3).forEach((n, i) => giyin(HALK[i + 2], hazir(n)));
}
const icerde = () => dunyasi && dunyasi.acik ? cl((dunyasi.n || 0) - 1, 0, 3) : 0;
giyin(HALK[0], BEN); HALK[0].k = 1;

function kisiAt(i, t) {
  const k = HALK[i], n = reduce ? 0 : Math.sin(t * 2.2 + i * 2) * .03, d = { w: 0, kol: 0, n, son: false };
  const vardi = sm(u(g.git, .93, 1)) * (dunyasi && dunyasi.acik ? 1 : 0), sevin = reduce ? 0 : vardi * Math.max(0, Math.sin(t * 4.4 + i * 1.7)) * .2 * (t - bitis < 4 ? 1 : 0);
  if (!i) {
    const S = [SENIN[0], .5, SENIN[1]], c0 = [C[0] + .4, C[1] + .5, C[2] - .2], l0 = Math.hypot(A[0] - c0[0], A[2] - c0[2]), l2 = Math.hypot(S[0] - Z[0], S[2] - Z[2]), L = l0 + KL + l2, q = g.git, m = mix(q, sm(q), .5) * L;
    let yon = [D[0], D[1]];
    if (m < l0) { const e = m / l0; d.p = [mix(c0[0], A[0], e), c0[1], mix(c0[2], A[2], e)]; }
    else if (m < l0 + KL) { const y = yol((m - l0) / KL); d.p = [y[0], y[1] + .48, y[2]]; }
    else { const e = (m - l0 - KL) / l2; d.p = [mix(Z[0], S[0], e), .5, mix(Z[2], S[2], e)]; yon = [S[0] - Z[0], S[2] - Z[2]]; }
    d.ry = Math.atan2(yon[0], yon[1]); if (q > .93) { let f = 1.2 - d.ry; f = Math.atan2(Math.sin(f), Math.cos(f)); d.ry += f * sm(u(q, .93, 1)); }
    if (q > 0 && q < 1) { d.w = Math.sin(m * 1.5); d.p[1] += Math.abs(d.w) * .1; } else { d.kol = q ? vardi * .8 * (t - bitis < 4 ? 1 : 0) : selam(t, .4); d.p[1] += sevin; }
  } else {
    const [x, z, r] = YERLER[i];
    if (i === 1 && dunyasi && dunyasi.acik === false && !dunyasi.ben) {
      d.p = [YAT[0], 1.16, YAT[2] + 1]; d.n = 0; d.yat = true; d.on = mul(model(d.p, 0), model([0, 0, 0], 0, [0, 0, 0], -Math.PI / 2 + n * .3));
    } else { d.p = [x, .5 + sevin, z]; d.ry = i === 1 ? mix(r, -.35, 1 - vardi) : r; d.kol = Math.max(i === 1 && dunyasi && (dunyasi.acik || dunyasi.ben) ? selam(t, 0) : 0, vardi * .8 * (t - bitis < 4 ? 1 : 0)); }
  }
  saka(k, d, t); if (!d.on) ekle(d, k.k);
  return d;
}
let selamT = -9, bitis = 0;
/** Karşı aydınlanınca bir kez el sallanır. */
const selam = (t, gec) => reduce ? 0 : ara(t - selamT - gec, .2, .5, 1.5, 1.9) * (.85 + .12 * Math.sin(t * 11));

/* ── etiketler ── Minecraft'taki ad etiketi */
const zzz = document.createElement("span"); zzz.className = "k-zz"; zzz.innerHTML = "<i>z</i><i>z</i><i>z</i>"; kutu.append(zzz);
function etiketle(S) {
  const koy = etiket(S, (i) => i === 0 ? SEN : i === 1 && dunyasi ? (dunyasi.ben ? SEN : dunyasi.host || "") : "", (i) => HALK[i].k > .6), u1 = S.find((q) => q.d.yat);
  koy(zzz, u1 ? [YAT[0] + .9, 2.6, YAT[2] - .6] : [0, 0, 0], !!u1 && HALK[1].k > .6);
}

/* ── kare ── */
const GECE = ["#0d1526", "#2b3a58", "#151c2a"].map(lin), AKSAM = ["#1b2542", "#7a5f78", "#2a2c40"].map(lin);
let giris = reduce ? 1 : 0;
function ciz(t) {
  const asp = M.boyut(), dik = asp < 1.25, a = g.isik, yk = sm(g.gel), sar = reduce ? 0 : 1;
  const uz = mix(mix(dik ? 38 : 36, dik ? 30 : 25, yk), 60, (1 - sm(giris)) * .25), yon = -.16 + yk * .14 + Math.sin(t * .23) * .02 * sar, egim = mix(.33, .27, yk) + Math.sin(t * .31) * .006 * sar;
  const hedef = [mix(-3.4, 0, yk), mix(.6, 1.4, yk), mix(6.4, 1.5, yk)], K = HALK.map((q, i) => ({ h: q, d: kisiAt(i, t) })).filter((q) => q.h.k > .02);
  const fz = (i) => .93 + .07 * tik(t, i + 2), L = [[[ATES[0], 1.5, ATES[2]], [1, .56, .27], 4.6 * tik(t, 0) * u(a, .1, .9)], ...ISIK.map(([p, r, hep], i) => [p, r, 3.4 * (hep ? 1 : a) * fz(i)])];
  const kp = u(g.s, .3, .5); if (kp > 0) { const p = yol(.5); L.push([[p[0], p[1] + 1.6, p[2]], [1, .55, .24], 2 * kp]); }
  M.kare({
    s: g.s, t, hedef, uz, yon, egim, kay: dik ? 0 : mix(.40, .42, yk), kayY: (dik ? .04 : -.02) + (sars > 0 ? Math.sin(sars * 40) * .006 * sars : 0), gun: norm([-.45, .8, .5]), gunR: [.40, .48, .74], G: 21, gm: [-4, 0, 7],
    gok: GECE.map((c, i) => c.map((v, j) => mix(v, AKSAM[i][j], a))), gece: 1 - a * .45, pen: a, lamba: mix(.05, 1, a), L, orgu: W_, kisiler: K, ates: [ATES, u(a, .3, .9)], izler: [[yol, iz]], ay: 4, perde: 0, sade: 1,
  });
  const S = HALK.map((_, i) => K.find((q) => q.h === HALK[i]) || { d: { p: [0, -99, 0] } }); etiketle(S);
}

/* ── döngü ── */
let saat = 0;
function dongu(dt, t) {
  saat = t;
  const yak = (k, v) => { const e = 1 - Math.exp(-dt * k); return v + e; };
  if (reduce) {
    if (!kirli) return; kirli = false; g.s = h.s; g.isik = h.isik; g.halk = h.halk; g.git = h.git; g.gel = Math.max(h.git, h.ev); iz = 1; HALK.forEach((k, i) => { k.k = !i ? 1 - h.ev : i === 1 ? h.halk : i - 1 <= icerde() ? h.halk : 0; });
  } else {
    giris = Math.min(1, giris + dt / 1.8); sars = Math.max(0, sars - dt * 2.4);
    g.s = h.s > g.s ? Math.min(h.s, g.s + dt * (h.git ? .75 : 1.1)) : Math.max(h.s, g.s - dt * .9);
    g.isik += (h.isik - g.isik) * yak(2.6, 0);
    HALK.forEach((k, i) => { const v = !i ? 1 - h.ev : h.halk && g.isik > h.isik * .5 && (i === 1 || i - 1 <= icerde()) ? 1 : 0; k.k = cl(k.k + Math.sign(v - k.k) * dt / .3); });
    iz = Math.min(1, iz + dt / 1.1);
    const o = g.git; if (h.git) { if (g.s > .9) g.git = Math.min(1, g.git + dt / 3.6); } else g.git = Math.max(0, g.git - dt * 1.6); if (o < 1 && g.git === 1) bitis = saat;
    g.gel += (Math.max(sm(u(g.git, .1, .9)), h.ev) - g.gel) * yak(h.ev ? 1.8 : 4, 0);
  }
  ciz(saat); M.uyarla(dt);
}

/* ── sayfalar ── */
const ozet = (v) => { const l = v.line && (v.line.tr || v.line.en), st = v.status; return { host: (v.shared && v.shared.host) || v.host || "", yuz: v.hostProfile && !(v.shared && v.shared.host && v.shared.host !== v.host) ? v.hostProfile.avatar : null, acik: l ? l.state === "open" : null, n: st && st.state === "open" ? st.players : v.oyuncu || 0, ben: !!v.mine && !(v.shared && v.shared.host && v.shared.host !== v.host) }; };
const katil = () => {
  kirli = true; if (h.git) return;
  // Kendi dünyan: yürünecek yol yok, evin ışıkları yanar.
  if (h.ev) { h.isik = 1; dunyasi.acik = true; selamT = saat; return; }
  if (h.s < yer(6)) iz = 0; h.s = yer(6); h.git = 1;
};
const veri = document.getElementById("kdata"), form = document.getElementById("join");
if (veri) {
  const v = JSON.parse(veri.textContent); setTimeout(() => { karsi(v); selamT = saat + .5; }, reduce ? 0 : 500);
  const ac = document.getElementById("open");
  if (ac) { ac.addEventListener("click", katil); const uz = (n) => () => { if (!h.git) { h.s = yer(n); kirli = true; } }; ac.addEventListener("pointerenter", uz(1)); ac.addEventListener("pointerleave", uz(0)); ac.addEventListener("focus", uz(1)); ac.addEventListener("blur", uz(0)); }
} else if (form) {
  let v0 = null, st0 = "";
  const duy = (d) => {
    kirli = true; if (d.v !== v0) { v0 = d.v; karsi(v0 ? ozet(v0) : null); if (v0) selamT = saat + .4; }
    const bulunamadi = d.st === "bad" && d.n === 6; h.s = yer(bulunamadi ? 3 : d.n); if (bulunamadi && st0 !== "bad") sars = 1; if (d.n === 6 && d.st === "checking" && st0 !== "checking") iz = 0; st0 = d.st;
    if (h.git) h.s = yer(6);
  };
  form.addEventListener("kod", (e) => duy(e.detail)); if (form.kod) duy(form.kod);
  document.getElementById("jopen").addEventListener("click", katil);
}
M.basla(cv, dongu, () => { kirli = true; }, kapat);
window.__kopru = { h, g, karsi, katil, get px() { return M.px; }, tri: W_.n / 3 };
})();
