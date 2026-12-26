/*
 * Sitenin 3B sahnelerinin ortak motoru: blok örgüsü, ışık, gölge, gök, skin giydirilen insanlar. Kütüphane yok:
 * düz WebGL2. Sahneler (`cine.js` ana sayfa, `kopru.js` davet ve Katıl) dünyayı kurar, her karede `kare({...})` çağırır.
 * `CubbyMotor(canvas)` WebGL2 yoksa null döner; sayfa o zaman çizim/metin hâliyle kalır.
 */
window.CubbyMotor = (cv) => {
"use strict";
const gl = cv.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
if (!gl) return null;
const HDR = !!gl.getExtension("EXT_color_buffer_float");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ── küçük matematik ── */
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, k) => a + (b - a) * k, u = (x, a, b) => cl((x - a) / (b - a));
const sm = (x) => x * x * (3 - 2 * x), smr = (x) => x * x * x * (x * (6 * x - 15) + 10);
/** a–b arası açılır, c–d arası kapanır. */
const ara = (s, a, b, c, d) => sm(u(s, a, b)) * (1 - sm(u(s, c, d)));
const hash = (x, y, z = 0) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
const lin = (h) => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) / 255) ** 2.2);
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const look = (e, t) => { const z = norm([e[0] - t[0], e[1] - t[1], e[2] - t[2]]), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]); };
/** Model: yer + Y dönüşü + (eklemden) X dönüşü + ölçek. */
const model = (p, ry, piv = [0, 0, 0], rx = 0, rz = 0, k = 1) => {
  const cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
  const Y = new Float32Array([cy * k, 0, -sy * k, 0, 0, k, 0, 0, sy * k, 0, cy * k, 0, p[0], p[1], p[2], 1]);
  const J = mul(new Float32Array([cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, piv[0], piv[1], piv[2], 1]), new Float32Array([1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1]));
  return mul(Y, J);
};
const ID = model([0, 0, 0], 0);

/* ── örgü ── köşe: uzaklık3 merkez3 normal3 uv2 renk3 gölge1 doğuş1 tür1 = 17 */
const ST = 17;
const FACES = [
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
];
/** Kutu: `sz` ölçü, `ry` dönüş, `skip(yüz)`, `ao(yüz, köşe)`. Türler: 0 düz, 1 çimen, 2 su, 3 ışık, 4 bulut, 5 pencere, 6 tahta */
function box(out, c, sz, col, birth, kind = 0, ry = 0, skip, ao) {
  const cy = Math.cos(ry), sy = Math.sin(ry), rot = (v) => [v[0] * cy + v[2] * sy, v[1], -v[0] * sy + v[2] * cy];
  FACES.forEach(([n, a, b], f) => {
    if (skip && skip(n)) return;
    const V = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => ({ o: rot([0, 1, 2].map((i) => (n[i] + a[i] * p + b[i] * q) * sz[i] / 2)), uv: [(p + 1) / 2, (q + 1) / 2], ao: ao ? ao(n, a, b, p, q) : 1 }));
    const N = rot(n), T = V[0].ao + V[2].ao > V[1].ao + V[3].ao ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0];
    for (const i of T) { const v = V[i]; out.push(...v.o, ...c, ...N, ...v.uv, ...col, v.ao, birth, kind); }
  });
}

const P = {
  grass: "#6fa552", dirt: "#8a5f42", stone: "#84888c", stone2: "#6f7478", log: "#5c4229", plank: "#c39a63", plank2: "#b48a55", roof: "#8e4434", roof2: "#7b3a2d", leaf: "#4c8a3c", leaf2: "#3e7634", pink: "#f3a3c4", pink2: "#e588b1",
  sand: "#e0cd97", sand2: "#c9b27b", snow: "#edf3f7", pine: "#2f5f4c", cactus: "#4f8f45", orange: "#dd7c33", orange2: "#c9602b", water: "#3f8fd6", door: "#6b4a2e", mud: "#6d5a48", moss: "#8a9c46",
};
for (const k in P) P[k] = lin(P[k]);
const ton = (T, s) => { let i = 0; while (i < T.length - 2 && s > T[i + 1][0]) i++; const k = sm(u(s, T[i][0], T[i + 1][0])); return T[i].slice(1).map((v, j) => Array.isArray(v) ? v.map((q, n) => mix(q, T[i + 1][j + 1][n], k)) : mix(v, T[i + 1][j + 1], k)); };
const LAMP = lin("#ffb45a"), YES = lin("#6CC04A");

/* ── dünya ── */
/** Boş bir dünya: `put` blok, `EK` küçük parça [merkez, ölçü, renk, doğuş, tür, dönüş], `orgu()` çizilecek örgü.
 *  Doğuş: -1 hep var, -2 hep var ve feneri sönmez, 0+ `s` o değere gelince belirir. */
function dunya() {
const B = new Map(), key = (x, y, z) => x + "," + y + "," + z, EK = [], ISIK = [];
const put = (x, y, z, col, b, k = 0) => B.set(key(x, y, z), { x, y, z, col, b, k });
const agac = (x, z, y0, h, r, A, A2, b, ty = 1) => {
  for (let y = 1; y <= h; y++) put(x, y0 + y, z, P.log, b + y * .02);
  const R = Math.ceil(r);
  for (let i = -R; i <= R; i++) for (let j = -2; j <= 3; j++) for (let k = -R; k <= R; k++) {
    const d = Math.hypot(i, j * 1.35 * ty, k) + hash(x + i, j, z + k) * 1.25;
    if (d < r && !B.has(key(x + i, y0 + h + j, z + k))) put(x + i, y0 + h + j, z + k, hash(i, j, k) > .45 ? A : A2, b < 0 ? b : b + .1 + d * .025);
  }
};
const fener = (x, y, z, b, h = 1.5) => { EK.push([[x, y + .5 + h / 2, z], [.2, h, .2], P.log, b], [[x, y + .5 + h + .2, z], [.46, .46, .46], LAMP, b + .03, 3], [[x, y + .5 + h + .48, z], [.56, .12, .56], P.stone2, b + .03]); return [x, y + .5 + h + .2, z]; };
const orgu = () => {
const dunya = [];
for (const q of B.values()) {
  const full = (x, y, z) => B.get(key(x, y, z));
  box(dunya, [q.x, q.y, q.z], [1, 1, 1], q.col, q.b, q.k, 0,
    (n) => { const o = full(q.x + n[0], q.y + n[1], q.z + n[2]); return o && o.b <= q.b; },
    (n, a, b, p, r) => { const f = (i, j) => full(q.x + n[0] + a[0] * i + b[0] * j, q.y + n[1] + a[1] * i + b[1] * j, q.z + n[2] + a[2] * i + b[2] * j) ? 1 : 0, s1 = f(p, 0), s2 = f(0, r); return 1 - (s1 && s2 ? 3 : s1 + s2 + f(p, r)) * .21; });
}
for (const [c, sz, col, b, k = 0, ry = 0] of EK) box(dunya, c, sz, col, b, k, ry);
return vao(dunya);
};
/** Yarıçapı R olan ada; `yuk(x, z)` yüzeyin yüksekliği, m merkezi. */
const ada = (R, yuk, m = [0, 0, 0], b = -1) => {
  const n = Math.ceil(R) + 1; for (let x = -n; x <= n; x++) for (let z = -n; z <= n; z++) {
    const d = Math.hypot(x, z) + (hash(x + m[0], z + m[2]) - .5) * 1.3; if (d > R) continue;
    const h = yuk(x, z), dip = Math.min(6, 1 + Math.floor((R - d) * .75 + hash(x, z, 2) * 1.8));
    for (let y = h; y >= -dip; y--) put(m[0] + x, m[1] + y, m[2] + z, y === h ? P.grass : h - y < 2 + hash(x, y, z) * 1.6 ? P.dirt : hash(x, y, z) > .5 ? P.stone : P.stone2, b, y === h ? 1 : 0);
  }
};
/** x −4..1, z −7..−3'teki ev; kapısı öne bakar. `b(parça, x, y, z)` doğuş: 0 duvar, 1 çatı, 2 alınlık, 3 baca. */
const ev = (b) => {
  const X0 = -4, X1 = 1, Z0 = -7, Z1 = -3;
  for (let y = 1; y <= 3; y++) for (let x = X0; x <= X1; x++) for (let z = Z0; z <= Z1; z++) {
    if (x > X0 && x < X1 && z > Z0 && z < Z1) continue;
    const kose = (x === X0 || x === X1) && (z === Z0 || z === Z1), kapi = z === Z1 && x === -2 && y < 3, pen = y === 2 && ((z === Z1 && (x === 0 || x === -3)) || (x === X0 && z === -5));
    put(x, y, z, kapi ? P.door : kose ? P.log : y === 1 ? P.stone : P.plank, b(0, x, y, z), pen ? 5 : kose || y === 1 ? 0 : 6);
  }
  for (let i = 0; i <= 2; i++) for (let x = X0 - 1; x <= X1 + 1; x++) for (const z of i === 2 ? [-6, -5, -4] : [Z0 - 1 + i, Z1 + 1 - i]) put(x, 3 + i, z, (x + i) % 2 ? P.roof : P.roof2, b(1, x, i, z));
  for (const x of [X0, X1]) for (let z = Z0 + 1; z <= Z1 - 1; z++) put(x, 4, z, P.plank2, b(2, x, 4, z), 6);
  for (let y = 4; y <= 6; y++) put(-3, y, -6, P.stone2, b(3, -3, y, -6));
};
/** Serpiştirilmiş çiçekler; ateşin çevresi boş kalır. */
const cicek = (yuk, b, ates) => ["#ffd75e", "#ffffff", "#ff7d6b", "#c79bff"].map(lin).forEach((c, i) => { for (let n = 0; n < 6; n++) { const x = Math.round((hash(i, n) - .5) * 14), z = Math.round((hash(n, i, 3) - .4) * 12), q = B.get(key(x, yuk(x, z), z)), g = b(i, n); if (!q || q.k !== 1 || B.has(key(x, q.y + 1, z)) || Math.hypot(x - ates[0], z - ates[2]) < 3.6) continue; EK.push([[x, q.y + .68, z], [.1, .36, .1], P.leaf, g], [[x, q.y + .92, z], [.3, .24, .3], c, g]); } });
const ocak = (A, b) => {
  [0, 1.05, 2.1].forEach((r) => EK.push([[A[0], .64, A[2]], [1.15, .22, .24], P.log, b, 0, r]));
  for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283; EK.push([[A[0] + Math.cos(a) * .85, .6, A[2] + Math.sin(a) * .85], [.34, .26, .34], P.stone2, b, 0, a]); }
};
return { B, key, put, EK, ISIK, agac, fener, orgu, ada, ev, cicek, ocak };
}
const bulut = [];
for (let i = 0; i < 46; i++) { const x = (hash(i, 1) - .5) * 150, z = -hash(i, 2) * 95 + 24, y = -13 - hash(i, 3) * 9, w = 7 + hash(i, 4) * 13, d = 5 + hash(i, 5) * 8; box(bulut, [x, y, z], [w, 1.6, d], [1, 1, 1], -1, 4); box(bulut, [x + w * .15, y + 1.3, z], [w * .55, 1.4, d * .6], [1, 1, 1], -1, 4); }

/* ── gölgelendiriciler ── */
const GK = `
uniform vec3 uUst,uUfuk,uAlt; uniform vec2 uRes; uniform vec4 uGoz; uniform float uGece,uT,uPe,uSa;
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
vec3 gok(float e){return e>0.?mix(uUfuk,uUst,1.-exp(-e*4.2)):mix(uUfuk,uAlt,1.-exp(e*3.2));}
float elev(){vec2 n=gl_FragCoord.xy/uRes*2.-1.;return n.y*uGoz.x-uGoz.y;}`;
const VS = `#version 300 es
layout(location=0)in vec3 aO;layout(location=1)in vec3 aC;layout(location=2)in vec3 aN;layout(location=3)in vec2 aU;layout(location=4)in vec3 aK;layout(location=5)in vec3 aX;
uniform mat4 uVP,uM,uSM;uniform float uS;out vec3 vP,vX;flat out vec3 vN,vK,vC;out vec2 vU;out vec4 vS;
void main(){float b=aX.y,k=b<0.?1.:clamp((uS-b)/.11,0.,1.),e=1.-pow(1.-k,3.);float s=e*(1.+.35*sin(3.1416*k)*(1.-k));
vec3 p=aC+aO*s;p.y+=(1.-e)*(b>2.9?3.2:-3.6);vec4 w=uM*vec4(p,1.);vP=w.xyz;vN=mat3(uM)*aN;vK=aK;vX=aX;vU=aU;vC=aC;vS=uSM*w;gl_Position=uVP*w;}`;
const FS = `#version 300 es
precision highp float;precision highp sampler2DShadow;in vec3 vP,vX;flat in vec3 vN,vK,vC;in vec2 vU;in vec4 vS;out vec4 o;
uniform vec3 uGun,uGunR,uEye;uniform float uPen,uLa;uniform vec3 uBoya;uniform vec4 uL[8];uniform vec3 uLR[8];uniform sampler2DShadow uGolge;${GK}
float golge(vec3 N){vec3 q=vS.xyz/vS.w*.5+.5;if(q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.)return 1.;float r=0.;q.z-=.0016;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)r+=texture(uGolge,vec3(q.xy+vec2(i,j)/1536.,q.z));return r/9.;}
void main(){vec3 N=normalize(vN),c=vK*uBoya;float kind=vX.z,e=elev();vec3 sky=gok(e);float d=length(uEye-vP);
if(kind>3.5&&kind<4.5){float up=N.y*.5+.5;vec3 k=mix(uAlt*1.3+uUfuk*.10,uUfuk*.75+uUst*.5,up);o=vec4(mix(sky,k,.55*exp(-d*.006)),1.);return;}
vec2 t=clamp(floor(vU*8.),0.,7.);float n=h2(t+vC.xz*7.3+vC.y*3.1+N.xy*11.),nb=h2(vC.xz*1.7+vC.y);
if(kind<4.5||kind>5.5)c*=.86+.22*n+.10*nb;
if(kind>.5&&kind<1.5&&N.y<.5){float yy=t.y+step(.5,h2(vec2(t.x,vC.x+vC.z*3.)));if(yy<6.)c=vec3(.235,.125,.068)*(.8+.35*n);}
if(kind>5.5){c*=(mod(t.y,4.)<.5?.72:1.)*(mod(t.x+floor(t.y/4.)*4.,8.)<.5?.82:1.);}
float ao=vX.x;vec3 em=vec3(0.);
if(kind>2.5&&kind<3.5)em=c*5.2*(vX.y>-1.5&&vX.y<0.?uLa:1.);
if(kind>4.5&&kind<5.5){vec2 g=abs(vU-.5);float cr=step(.42,max(g.x,g.y))+step(g.x,.06)+step(g.y,.06);c=cr>.5?vec3(.12,.07,.035):vec3(.10,.14,.20);if(cr<.5)em=vec3(1.,.55,.18)*3.6*uPen*(.85+.15*n);}
float yeni=step(gl_FragCoord.x/uRes.x,uPe),isl=max(yeni,uSa);
float sp=0.;if(kind>1.5&&kind<2.5){float w=h2(t+floor(uT*1.6+n*4.));c*=.8+.35*w;sp=(.25+.3*step(.86,w))*isl+yeni*.5;}
float sun=max(dot(N,uGun),0.)*golge(N);vec3 amb=mix(uAlt*1.1+uUfuk*.10,uUst*1.15+uUfuk*.34,N.y*.5+.5);
vec3 li=amb*ao+uGunR*sun*mix(ao,1.,.5);
float duz=0.;for(int i=0;i<8;i++){vec3 l=uL[i].xyz-vP;float r=length(l);l/=r;float at=uL[i].w/(1.+r*r*.16)*smoothstep(15.,4.,r);duz+=smoothstep(11.,0.,floor(r))*min(uL[i].w,3.)*.11;li+=uLR[i]*at*(max(dot(N,l),0.)*.85+.15)*ao;}
// shader'sız görünüş: gölge yok, ışık blok blok ve düz
vec3 dl=(uUst*2.2+uUfuk*.55+vec3(.02)+vec3(1.,.86,.66)*min(duz,.62))*(N.y>.5?1.:abs(N.x)>.5?.62:.8)*mix(1.,ao,.6);li=mix(dl,li,isl);em*=mix(.24,1.,isl);
vec3 V=normalize(uEye-vP);float rim=pow(1.-max(dot(N,V),0.),3.)*.18;
vec3 q=c*li+em+sky*(sp+rim*ao);float f=1.-exp(-max(d-34.,0.)*.0085);o=vec4(mix(q,sky,f*(em.x>.0?.35:1.)),1.);}`;
const SVS = VS.replace("gl_Position=uVP*w;", "gl_Position=uSM*w;"), SFS = `#version 300 es
precision mediump float;void main(){}`;
const TAM = `#version 300 es
out vec2 v;void main(){v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,.99999,1.);}`;
const GFS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;${GK}
void main(){float e=elev();vec3 c=gok(e);vec2 n=v*2.-1.;vec2 a=vec2(n.x*uGoz.x*uRes.x/uRes.y+uGoz.z*.9,e)*54.;vec2 i=floor(a);float h=h2(i);
if(h>.965&&e>-.1){vec2 f=abs(fract(a)-.5-(vec2(h2(i+3.),h2(i+7.))-.5)*.6);float r=.045+.05*h2(i+1.);c+=step(max(f.x,f.y),r)*(.5+.5*sin(uT*(1.+h2(i+5.)*2.)+h*90.))*uGece*(.3+1.1*h2(i+2.))*smoothstep(-.02,.22,e);}
// shader'la gelen kutup ışıkları
if(uGece>.01&&uPe>0.){float g=step(gl_FragCoord.x/uRes.x,uPe)*uGece,ax=floor(a.x/54.*110.)/110.,ey=floor(e*150.)/150.;for(int i=0;i<3;i++){float fi=float(i),y=ey-(.075+.055*fi+.028*sin(ax*6.+uT*.22+fi*2.1)+.012*sin(ax*17.-uT*.31+fi));float k=y>0.?exp(-y*17.):exp(y*120.);c+=mix(vec3(.10,.85,.42),vec3(.42,.22,.95),clamp(y*9.+fi*.18,0.,1.))*k*(.45+.55*h2(vec2(floor(ax*110.+uT*.8),fi)))*(.6+.4*sin(ax*9.+fi*3.+uT*.3))*.30*g;}}
vec2 m=vec2((a/54.).x-(-.05-.36*step(uRes.y,uRes.x)+uGoz.w*.7),e-.085);float M=max(abs(m.x),abs(m.y));c+=vec3(.95,1.,1.15)*step(M,.017)*1.5*uGece*(.86+.14*h2(floor(m*130.)))+vec3(.35,.45,.8)*uGece*.10*exp(-length(m)*9.);
o=vec4(c,1.);}`;
const KFS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uA;uniform vec2 uD;uniform float uE;
void main(){vec3 c=vec3(0.);if(uE>0.){for(int i=0;i<4;i++){vec3 q=min(texture(uA,v+uD*(vec2(i&1,i>>1)-.5)*2.).rgb,vec3(9.));float l=max(q.r,max(q.g,q.b));c+=q*smoothstep(uE,uE*2.6,l)*.25;}}
else{float w[5]=float[5](.227,.194,.121,.054,.016);c=texture(uA,v).rgb*w[0];for(int i=1;i<5;i++)c+=(texture(uA,v+uD*float(i)*1.35).rgb+texture(uA,v-uD*float(i)*1.35).rgb)*w[i];}o=vec4(c,1.);}`;
const CFS = `#version 300 es
precision highp float;in vec2 v;out vec4 o;uniform sampler2D uA,uB,uC;uniform float uT,uKoyu,uPe,uSa;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
void main(){float yeni=step(v.x,uPe),isl=max(yeni,uSa);vec3 c=texture(uA,v).rgb+(texture(uB,v).rgb*.55+texture(uC,v).rgb*.75)*isl;vec2 q=v-.5;c*=1.-dot(q,q)*.75;c=aces(c*1.02);c=pow(mix(vec3(dot(c,vec3(.2126,.7152,.0722))),c,.84),vec3(1./2.2));
if(uPe>0.&&uPe<1.02)c+=vec3(.75,1.,.7)*(step(abs(v.x-uPe),.0011)+.16*exp(-abs(v.x-uPe)*42.));
c=mix(c,vec3(.1255),uKoyu);c+=(fract(sin(dot(gl_FragCoord.xy+fract(uT)*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.014;o=vec4(c,1.);}`;
function prog(v, f) {
  const p = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const U = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; U[a.replace("[0]", "")] = gl.getUniformLocation(p, a); }
  return { p, U };
}
let pD, pS, pG, pK, pC;
try { pD = prog(VS, FS); pS = prog(SVS, SFS); pG = prog(TAM, GFS); pK = prog(TAM, KFS); pC = prog(TAM, CFS); } catch (e) { console.error("sahne", e); return null; }
function vao(arr) {
  const a = gl.createVertexArray(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
  [3, 3, 3, 2, 3, 3].reduce((o, n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, ST * 4, o * 4); return o + n; }, 0);
  return { a, n: arr.length / ST };
}
const CL = vao(bulut), bos = gl.createVertexArray();
const kup = (col, k, s = 1) => { const o = []; box(o, [0, 0, 0], [s, s, s], col, -2, k); return vao(o); };
const ALEV = [kup(lin("#ff8a2a"), 3), kup(lin("#ffd05a"), 3), kup(lin("#ff5a1e"), 3)], IZ = kup(YES, 3), DUMAN = kup(lin("#d8d2cc"), 0);

/* ── insanlar ── skin'in kendisi kutulara giydirilir */
const PX = 1.9 / 32;
/** `img` 64×64 (ya da eski 64×32) skin; `ust`: skin yalnız kafaysa gövdenin rengi. Parçaları döner. */
function giydir(img, ust = [.05, .22, .22]) {
  const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d", { willReadFrequently: true }); x.imageSmoothingEnabled = false; const es = img.width / 64 || 1; x.drawImage(img, 0, 0, 64, img.height / es);
  if (img.height < img.width) { x.drawImage(img, 0, 16 * es, 16 * es, 16 * es, 16, 48, 16, 16); x.drawImage(img, 40 * es, 16 * es, 16 * es, 16 * es, 32, 48, 16, 16); }
  const D = x.getImageData(0, 0, 64, 64).data;
  const px = (a, b) => { const i = (b * 64 + a) * 4; return D[i + 3] > 127 ? [0, 1, 2].map((k) => (D[i + k] / 255) ** 2.2) : null; };
  const ana = px(8, 8) || px(9, 12) || [.4, .4, .4], yed = { bas: ana, gov: ust, kol: ust.map((v) => v * .9), bac: [.035, .045, .085] };
  // [ad, w,h,d, skin u,v, eklem]
  const parca = (tip, w, h, d, U, V, off, kat) => {
    const o = [], q = [[[1, 0, 0], U + d + w, V + d, d, h], [[-1, 0, 0], U, V + d, d, h], [[0, 1, 0], U + d, V, w, d], [[0, -1, 0], U + d + w, V, w, d], [[0, 0, 1], U + d, V + d, w, h], [[0, 0, -1], U + 2 * d + w, V + d, w, h]];
    q.forEach(([n, su, sv, a, b]) => { const F = FACES.find((f) => f[0].every((v, i) => v === n[i])), S = [w, h, d], A = F[1], Bb = F[2]; for (let i = 0; i < a; i++) for (let j = 0; j < b; j++) {
      const col = (kat && px(su + i + kat[0], sv + j + kat[1])) || px(su + i, sv + j) || yed[tip], p = (i + .5) - a / 2, r = b / 2 - (j + .5);
      const m = [0, 1, 2].map((e) => (n[e] * S[e] / 2 + A[e] * p + Bb[e] * r + off[e]) * PX), ce = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([g, k]) => [0, 1, 2].map((e) => (A[e] * g + Bb[e] * k) * PX * .502));
      for (const t of [0, 1, 2, 0, 2, 3]) o.push(...ce[t], ...m, ...n, .5, .5, ...col, 1, -1, 0);
    } }); return vao(o);
  };
  return [
    [parca("bas", 8, 8, 8, 0, 0, [0, 4, 0], [32, 0]), [0, 24, 0], "bas"], [parca("gov", 8, 12, 4, 16, 16, [0, 6, 0]), [0, 12, 0], "gov"],
    [parca("kol", 4, 12, 4, 40, 16, [0, -5, 0]), [-6, 23, 0], "sag"], [parca("kol", 4, 12, 4, 32, 48, [0, -5, 0]), [6, 23, 0], "sol"],
    [parca("bac", 4, 12, 4, 0, 16, [0, -6, 0]), [-2, 12, 0], "bs"], [parca("bac", 4, 12, 4, 16, 48, [0, -6, 0]), [2, 12, 0], "bl"],
  ].map(([v, p, ad]) => [v, p.map((k) => k * PX), ad]);
}

/* ── çerçeveler ── */
let W = 0, H = 0, olcek = Math.min(devicePixelRatio || 1, 1.6), F = {};
const tex = (w, h, i, f, t, fil) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, null); for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, fil); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE); return x; };
const fb = (t) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); if (t) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return f; };
const SZ = 1536, gT = tex(SZ, SZ, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
const gF = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, gF); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, gT, 0);
function boyut() {
  const r = cv.getBoundingClientRect(), w = Math.max(2, Math.round(r.width * olcek)), h = Math.max(2, Math.round(r.height * olcek));
  if (w === W && h === H) return; W = cv.width = w; H = cv.height = h;
  for (const x of F.sil || []) x();
  const I = HDR ? gl.RGBA16F : gl.RGBA8, T = HDR ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, rb = (f) => { const x = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, x); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, f, w, h); return x; };
  const cR = rb(I), dR = rb(gl.DEPTH_COMPONENT24), ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, ms); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, cR); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, dR);
  const al = (k) => { const a = Math.max(2, w >> k), b = Math.max(2, h >> k), t = tex(a, b, I, gl.RGBA, T, gl.LINEAR); return { t, f: fb(t), w: a, h: b }; };
  const L = [al(0), al(2), al(2), al(4), al(4)];
  F = { ms, L, sil: [() => { gl.deleteRenderbuffer(cR); gl.deleteRenderbuffer(dR); gl.deleteFramebuffer(ms); L.forEach((q) => { gl.deleteTexture(q.t); gl.deleteFramebuffer(q.f); }); }] };
}

/* ── kare ── */
let VP = ID;
const BIR = [1, 1, 1];
const ekran = (p) => { const m = VP, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w]; };
/** Bir kare. `o`: s, t, hedef, uz, yon, egim, kay, kayY, gun, gunR, gok, gece, pen, lamba, perde, sade, L, orgu, kisiler, ates, izler. */
function kare(o) {
  const { s, t, hedef: [tx, ty, tz], uz, yon, egim, kay, kayY, gun, perde = 2, sade = 0, gm = [0, 0, 0], G = 17 } = o, asp = W / H;
  const tan = Math.tan(.30), n = .5, f = 260, eye = [tx + Math.sin(yon) * Math.cos(egim) * uz, ty + Math.sin(egim) * uz, tz + Math.cos(yon) * Math.cos(egim) * uz];
  VP = mul(new Float32Array([1 / (tan * asp), 0, 0, 0, 0, 1 / tan, 0, 0, -kay, -kayY, -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0]), look(eye, [tx, ty, tz]));
  const SM = mul(new Float32Array([1 / G, 0, 0, 0, 0, 1 / G, 0, 0, 0, 0, -1 / 45, 0, 0, 0, 0, 1]), look(gun.map((v, i) => v * 20 + gm[i]), gm));
  const parcalar = (U) => {
    gl.uniformMatrix4fv(U.uM, false, ID); if (U.uBoya) gl.uniform3f(U.uBoya, 1, 1, 1); gl.bindVertexArray(o.orgu.a); gl.drawArrays(gl.TRIANGLES, 0, o.orgu.n);
    for (const { h, d } of o.kisiler) if (h.parts) { if (U.uBoya) gl.uniform3fv(U.uBoya, d.boya || BIR); for (const [v, pv, ad] of h.parts) {
      let rx = 0, rz = 0; const sw = d.w * .75;
      if (ad === "sag") { rx = -sw; rz = -.05 - d.n - d.kol * 2.6; } else if (ad === "sol") { rx = sw; rz = .05 + d.n + (d.son ? d.kol * 2.6 : 0); } else if (ad === "bs") rx = sw; else if (ad === "bl") rx = -sw; else if (ad === "bas") rx = d.n * .8;
      gl.uniformMatrix4fv(U.uM, false, d.on ? mul(d.on, model([0, 0, 0], 0, pv, rx, rz)) : model(d.p, d.ry, pv, rx, rz)); gl.bindVertexArray(v.a); gl.drawArrays(gl.TRIANGLES, 0, v.n);
    } }
    if (U.uBoya) gl.uniform3f(U.uBoya, 1, 1, 1);
  };
  gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
  gl.bindFramebuffer(gl.FRAMEBUFFER, gF); gl.viewport(0, 0, SZ, SZ); gl.clear(gl.DEPTH_BUFFER_BIT); gl.useProgram(pS.p); gl.uniform1f(pS.U.uS, s); gl.uniformMatrix4fv(pS.U.uSM, false, SM); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); parcalar(pS.U); gl.disable(gl.POLYGON_OFFSET_FILL);
  gl.bindFramebuffer(gl.FRAMEBUFFER, F.ms); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
  const [ust, ufuk, alt] = o.gok, gece = o.gece, ort = (U) => { gl.uniform3fv(U.uUst, ust); gl.uniform3fv(U.uUfuk, ufuk); gl.uniform3fv(U.uAlt, alt); gl.uniform2f(U.uRes, W, H); gl.uniform4f(U.uGoz, tan, Math.tan(egim) * .8 + kayY * tan, -yon, o.ay ?? (asp < 1 ? .1 : .42)); gl.uniform1f(U.uGece, gece); gl.uniform1f(U.uT, reduce ? 0 : t); gl.uniform1f(U.uPe, perde); gl.uniform1f(U.uSa, sade); };
  gl.useProgram(pD.p); const U = pD.U; ort(U); gl.uniformMatrix4fv(U.uVP, false, VP); gl.uniformMatrix4fv(U.uSM, false, SM); gl.uniform1f(U.uS, s); gl.uniform3fv(U.uGun, gun); gl.uniform3fv(U.uGunR, o.gunR); gl.uniform3fv(U.uEye, eye); gl.uniform1f(U.uPen, o.pen); gl.uniform1f(U.uLa, o.lamba ?? 1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gT); gl.uniform1i(U.uGolge, 0);
  const L = o.L.slice(0, 8); while (L.length < 8) L.push([[0, -99, 0], BIR, 0]);
  gl.uniform4fv(U.uL, L.flatMap((l) => [...l[0], l[2]])); gl.uniform3fv(U.uLR, L.flatMap((l) => l[1]));
  parcalar(U);
  // alev
  const [ATES, guc] = o.ates; if (guc > .01) for (let i = 0; i < 9; i++) { const o = (reduce ? .3 + i * .07 : t * (.75 + hash(i, 1) * .5)) + hash(i, 7), k = o - Math.floor(o), b = (1 - k) * .46 * (i < 3 ? 1.25 : .8); gl.uniformMatrix4fv(U.uM, false, model([ATES[0] + (hash(i, 2) - .5) * .5 * (1 - k * .5), .75 + k * (i < 6 ? 1.0 : 1.9), ATES[2] + (hash(i, 3) - .5) * .5], i + k * 2, [0, 0, 0], 0, 0, (i < 6 ? b : b * .35) * guc)); const v = ALEV[i % 3]; gl.bindVertexArray(v.a); gl.drawArrays(gl.TRIANGLES, 0, v.n); }
  // bacanın dumanı: [yer, güç]
  if (o.duman && o.duman[1] > .01) for (let i = 0; i < 6; i++) { const q = (reduce ? 0 : t * .16) + i / 6, k = q - Math.floor(q), p = o.duman[0]; gl.uniformMatrix4fv(U.uM, false, model([p[0] + Math.sin(k * 4 + i) * .3 + k * 1.1, p[1] + k * 4.2, p[2]], i + k, [0, 0, 0], 0, 0, Math.sin(Math.PI * Math.min(1, k * 1.05)) * (.3 + k * .55) * o.duman[1])); gl.bindVertexArray(DUMAN.a); gl.drawArrays(gl.TRIANGLES, 0, DUMAN.n); }
  // kodun yeşil ışığı köprüyü önünden döşer: [yol, 0–1]
  for (const [yol, k] of o.izler) { if (k <= 0 || k >= 1) continue; for (let i = 0; i < 6; i++) { const q = cl(k - i * .018), p = yol(q); gl.uniformMatrix4fv(U.uM, false, model([p[0], p[1] + 1.3 + Math.sin(q * 22) * .15, p[2]], q * 14, [0, 0, 0], q * 9, 0, .62 * (1 - i * .15) * Math.min(1, k * 12, (1 - k) * 12))); gl.bindVertexArray(IZ.a); gl.drawArrays(gl.TRIANGLES, 0, IZ.n); } }
  gl.uniformMatrix4fv(U.uM, false, model([reduce ? 0 : (t * .35) % 40 - 10, 0, 0], 0)); gl.bindVertexArray(CL.a); gl.drawArrays(gl.TRIANGLES, 0, CL.n);
  gl.disable(gl.CULL_FACE); gl.depthFunc(gl.LEQUAL); gl.useProgram(pG.p); ort(pG.U); gl.bindVertexArray(bos); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.disable(gl.DEPTH_TEST);
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F.L[0].f); gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  gl.useProgram(pK.p); gl.uniform1i(pK.U.uA, 0); const gec = (a, b, dx, dy, e) => { gl.bindFramebuffer(gl.FRAMEBUFFER, b.f); gl.viewport(0, 0, b.w, b.h); gl.bindTexture(gl.TEXTURE_2D, a.t); gl.uniform2f(pK.U.uD, dx / a.w, dy / a.h); gl.uniform1f(pK.U.uE, e); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const Q = F.L; gec(Q[0], Q[1], 1, 1, HDR ? .8 : .7); gec(Q[1], Q[2], 1, 0, 0); gec(Q[2], Q[1], 0, 1, 0); gec(Q[1], Q[3], 1, 1, .001); gec(Q[3], Q[4], 1, 0, 0); gec(Q[4], Q[3], 0, 1, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.useProgram(pC.p); [0, 1, 3].forEach((q, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, Q[q].t); gl.uniform1i(pC.U[["uA", "uB", "uC"][i]], i); }); gl.uniform1f(pC.U.uT, reduce ? 0 : t); gl.uniform1f(pC.U.uKoyu, 0); gl.uniform1f(pC.U.uPe, perde); gl.uniform1f(pC.U.uSa, sade); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.activeTexture(gl.TEXTURE0);
}

/* zayıf bilgisayar: kareler uzun sürüyorsa çözünürlük düşer
 * (düşürmek kareyi hızlandırmıyorsa sınır ekrandadır, sahnede değil: eski çözünürlüğe dönülür ve bırakılır) */
let uyum = true, ort60 = .016, sayac = 0, deneme = null;
function uyarla(dt) {
  if (!uyum || dt >= .1) return; ort60 += (dt - ort60) * .06; if (++sayac < 60) return;
  if (deneme) { if (ort60 > deneme.dt * .88) { olcek = deneme.olcek; uyum = false; } deneme = null; sayac = 0; }
  else if (ort60 > .024 && olcek > .7) { deneme = { dt: ort60, olcek }; olcek = Math.max(.7, olcek * .75); sayac = 0; }
}
/** Titreyen ateş. */
const tik = (t, a) => reduce ? 1 : .86 + .10 * Math.sin(t * 9.1 + a) + .07 * Math.sin(t * 15.7 + a * 3);
/* ── küçük sahnelerin ortak işleri ── (davet, Katıl, indirme) */
/** Skinli kişiler, Minecraft'taki gibi ad etiketleri ve kafalara dokununca adların şakaları. `ust[i]`: skin yalnız kafaysa gövde rengi. */
function insanlar(cv, kutu, ust, degisti) {
  const HALK = ust.map(() => ({ parts: null, url: "", k: 0, sel: -9, saka: null })), hazir = (n) => "/heads/preset-" + n + ".png", en = document.documentElement.lang === "en";
  const giyin = (h, url) => { if (h.url === url) return; h.url = url; const i = new Image(); i.onload = () => { if (h.url !== url) return; try { h.parts = giydir(i, ust[HALK.indexOf(h)]); degisti(); } catch (e) { /* bozuk skin: hazır kafa kalır */ } }; i.onerror = () => { if (h.url === url && url !== hazir(3)) giyin(h, hazir(3)); }; i.src = url; };
  const SAKA = ["Dinnerbone", "jeb_", "Notch", "Grumm", "C418", "firatmio"], SELAM = en ? "Hi! I made Cubby." : "Selam! Cubby'yi ben yaptım.";
  /** Dokunulan zıplar; şakası varsa duruşu ya da rengi değişir. */
  const saka = (h, d, t) => {
    const z = reduce ? 0 : 1 - (t - h.sel) / .5, hop = z > 0 && z < 1 ? Math.sin(z * Math.PI) * .7 : 0;
    if (!d.yat && (h.saka === "Dinnerbone" || h.saka === "Grumm")) d.on = mul(model([d.p[0], d.p[1] + 1.95 + hop, d.p[2]], d.ry), model([0, 0, 0], 0, [0, 0, 0], 0, Math.PI));
    else if (h.saka === "jeb_") { const r = reduce ? 1 : t * 3; d.boya = [0, 2.1, 4.2].map((a) => .75 + .75 * Math.sin(r + a)); }
    else if (h.saka === "C418" && !d.yat && !reduce) { d.w = Math.sin(t * 7) * .7; d.ry += Math.sin(t * 3.5) * .5; }
    else if (h.saka === "firatmio" && !d.yat) d.kol = Math.max(d.kol, reduce ? .8 : .85 + .12 * Math.sin(t * 11));
    if (!d.on) d.p[1] += hop;
  };
  /** Beliren kişi büyüyerek çıkar (k 0–1). */
  const ekle = (d, k) => { const b = k * (1 + .3 * Math.sin(Math.PI * k)); if (b !== 1) d.on = model(d.p, d.ry, [0, 0, 0], 0, 0, Math.max(.001, b)); };
  const E = HALK.map(() => { const e = document.createElement("span"); e.className = "k-ad"; kutu.append(e); return e; }); let son = [];
  const koy = (e, p, gor) => { e.classList.toggle("on", gor); if (!gor) return; const [a, b] = ekran(p); e.style.transform = `translate(${((a * .5 + .5) * cv.clientWidth).toFixed(1)}px,${((.5 - b * .5) * cv.clientHeight).toFixed(1)}px) translate(-50%,-100%)`; };
  const etiketle = (S, ad, gor) => { son = S; S.forEach(({ d }, i) => { const k = HALK[i], y = k.saka === "firatmio" ? "firatmio: " + SELAM : k.saka === "C418" ? "C418 ♪" : k.saka || ad(i); if (E[i].textContent !== y) E[i].textContent = y; koy(E[i], d.yat ? [d.p[0], d.p[1] + .7, d.p[2] - 1.6] : [d.p[0], d.p[1] + 2.25, d.p[2]], !!y && gor(i)); }); return koy; };
  let sira = 0;
  document.addEventListener("click", (e) => {
    if (e.target.closest("a,button,input,label,select,.panel,.found,.dlside")) return;
    const r = cv.getBoundingClientRect(); let enYakin = 46, kim = -1;
    son.forEach(({ d }, i) => { if (d.p[1] < -50) return; const [a, b] = ekran([d.p[0], d.p[1] + 1, d.p[2]]), m = Math.hypot(r.left + (a * .5 + .5) * r.width - e.clientX, r.top + (.5 - b * .5) * r.height - e.clientY); if (m < enYakin) { enYakin = m; kim = i; } });
    if (kim < 0) return; const k = HALK[kim]; k.saka = k.saka ? null : SAKA[sira++ % SAKA.length]; k.sel = performance.now() / 1000; degisti();
  });
  return { HALK, giyin, hazir, saka, ekle, etiketle };
}
/** Sahne görünürken her karede `kare(geçen süre, saat)`; bağlam giderse `kapat`. */
function basla(cv, kare, degisti, kapat) {
  let once = 0, gor = true;
  const d = (ms) => { if (!gor) { once = 0; return; } requestAnimationFrame(d); const dt = once ? Math.min(.1, (ms - once) / 1000) : .016; once = ms; kare(dt, ms / 1000); };
  new IntersectionObserver((e) => { const v = e[0].isIntersecting; if (v && !gor) { gor = true; requestAnimationFrame(d); } else gor = v; }).observe(cv);
  cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); gor = false; kapat(); });
  addEventListener("resize", degisti);
  requestAnimationFrame((ms) => { d(ms); cv.parentElement.classList.add("on"); });
}
return { gl, insanlar, basla, reduce, cl, mix, u, sm, smr, ara, hash, lin, mul, norm, model, box, vao, P, LAMP, YES, ton, tik, dunya, giydir, ekran, kare, uyarla, boyut: () => (boyut(), W / H), get px() { return [W, H, olcek]; } };
};
