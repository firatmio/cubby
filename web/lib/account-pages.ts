/**
 * Hesap sayfaları: giriş, kod, kayıt, hesabım, bağlama ve "uygulamayla gir". Sunucuda üretilir,
 * formlarla çalışır (betik yalnız "uygulamayla gir" sayfasında onayı beklemek için). Formlar
 * `/api/account?op=…`'a gider.
 */

import type { Account, Device } from "./accounts.js";
import { ACCOUNT_TEXT, ago, type AccountText } from "./account-text.js";
import { TEXT as INVITE_TEXT } from "./i18n.js";
import { KOPRU_CSS, kopruHead, kopruHtml } from "./kopru.js";
import { avatarUrl, presetUrl } from "./avatar.js";
import { PRESETS } from "./handle.js";
import { cells, escapeHtml as e, layout, statusLine } from "./html.js";
import { newNonce } from "./http.js";
import { DOWNLOAD_PATH, LOGO } from "./theme.js";
import { SCENE_CSS, sceneHtml } from "./scene.js";
import { cabinetHtml, EMBLEM_STYLE, shelfHtml, tiersAll, tiersGot, type EmblemState } from "./emblems.js";
import { colorCss, cosmeticOf, COSMETIC_STYLE, frameSvg } from "./cosmetics.js";
import type { ColorDef, FrameDef } from "./cosmetics-data.js";
import type { Lang } from "./i18n.js";
import type { Login } from "./logins.js";
import type { Provider } from "./oauth.js";
import type { FriendsView, Person } from "./friends.js";
import type { InvitePreview } from "./preview.js";
import type { LinkView } from "./web-auth.js";

const STYLE = `
.page.narrow{grid-template-columns:minmax(0,460px);justify-content:center;align-items:start;padding-top:6vh}
.card{display:grid;gap:18px;padding:30px;border:1px solid transparent;border-radius:28px;background:var(--surface)}
.card h1{margin:0;font-size:32px;letter-spacing:-.02em}
.card h2{margin:0;font-size:18px;font-weight:650}
.card p{margin:0;color:var(--text-2);font-size:15px}
.stack{display:grid;gap:22px}
form{display:grid;gap:12px;margin:0}
label{display:grid;gap:6px;color:var(--text-2);font-size:13px;font-weight:600}
input[type=email],input[type=text],input[type=password]{height:46px;padding:0 14px;border:1px solid var(--line-strong);border-radius:14px;
background:rgba(255,255,255,.05);color:var(--text);font:inherit;font-size:16px}
input:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
input.code{font-family:var(--mono);font-size:24px;letter-spacing:.3em;text-align:center}
.handle{display:flex;align-items:center;border:1px solid var(--line-strong);border-radius:14px;background:rgba(255,255,255,.05)}
.handle span{padding-left:14px;color:var(--text-3);font-size:16px}
.handle input{flex:1;border:0;background:none}
.hint{color:var(--text-3);font-size:12px;font-weight:500}
.btn.full{width:100%}
.or{display:flex;align-items:center;gap:12px;color:var(--text-3);font-size:13px}
.or::before,.or::after{content:"";flex:1;height:1px;background:var(--line)}
details summary{cursor:pointer;color:var(--text-2);font-size:14px;list-style:none}
details summary::-webkit-details-marker{display:none}
details[open] summary{margin-bottom:12px}
.err{padding:10px 12px;border-radius:12px;background:var(--danger-soft);color:var(--danger);font-size:14px}
.ok{padding:10px 12px;border-radius:12px;background:rgba(108,192,74,.14);color:var(--accent);font-size:14px}
.note{padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);color:var(--text-2);font-size:14px}
.head{position:relative;display:inline-block;flex:none;overflow:hidden;border-radius:22%;background:var(--surface-3)}
.head i{position:absolute;inset:0;background-size:800% 800%;image-rendering:pixelated}
.head i+i{background-position:71.4286% 14.2857%}
.head i:first-child{background-position:14.2857% 14.2857%}
.who{display:flex;align-items:center;gap:16px}
.who b{display:block;font-size:22px}
.who span{color:var(--text-2)}
.presets{display:flex;flex-wrap:wrap;gap:8px}
.presets label{display:block;cursor:pointer}
.presets input{position:absolute;opacity:0}
.presets .head{border:2px solid transparent}
.presets input:checked+.head{border-color:var(--accent)}
.presets input:focus-visible+.head{outline:2px solid var(--accent);outline-offset:2px}
.check{display:flex;align-items:flex-start;gap:10px;color:var(--text);font-size:15px;font-weight:500}
.check input{margin-top:4px;accent-color:var(--accent)}
.rows{display:grid;margin:0;padding:0;list-style:none}
.rows li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line)}
.rows li:first-child{border-top:0}
.rows b{display:block;font-weight:600}
.rows small{color:var(--text-3);font-size:13px}
.rows form{display:block}
main .btn.small{height:var(--h-md);padding:0 18px;font-size:15px}
main .btn:not(.primary):not(.danger){background:var(--surface-2);color:var(--text)}
main .btn:not(.primary):not(.danger):hover{background:var(--surface-3)}
.row{display:flex;flex-wrap:wrap;gap:10px}
.user{display:flex;align-items:center;gap:10px;color:var(--text-2);font-size:14px;text-decoration:none}
.choices{display:grid;gap:12px}
.choice{display:flex;align-items:center;gap:14px;padding:14px;border:1px solid var(--line-strong);border-radius:18px}
.choice div{flex:1}
.cells{justify-content:center}
.pill{display:inline-flex;align-items:center;height:34px;padding:0 14px;border:1px solid var(--line-strong);border-radius:999px;color:var(--text-2);font-size:14px}
.pill.on{border-color:rgba(108,192,74,.4);color:var(--accent)}
.rows .person{display:flex;align-items:center;gap:12px}
.rows .acts{display:flex;gap:8px}
input.link{height:40px;padding:0 12px;border:1px solid var(--line-strong);border-radius:12px;background:rgba(255,255,255,.05);color:var(--text);font:inherit;font-size:14px}
@media (max-width:520px){.card{padding:20px}}
`;

/** Skin'in yüzü ve şapka katmanı; `url` 64×64 skin. */
export function head(url: string, size: number): string {
  const bg = `background-image:url('${e(url)}')`;
  return `<span class="head" style="width:${size}px;height:${size}px"><i style="${bg}"></i><i style="${bg}"></i></span>`;
}

export { avatarUrl, presetUrl };

/** Profilin yüzü, giyilen çerçeveyle; çerçeve yüzün dışına taşar (yerleşimi değiştirmez). */
function framedHead(a: Account, size: number): string {
  const frame = cosmeticOf(a.equipped.frame) as FrameDef | undefined;
  const h = head(avatarUrl(a), size);
  return frame ? `<span class="fhead">${h}<span class="frame">${frameSvg(frame, "p")}</span></span>` : h;
}

/** Ad (giyilen renkle) ve unvan. */
function nameHtml(v: Base, a: Account): string {
  const color = cosmeticOf(a.equipped.color) as ColorDef | undefined;
  const title = cosmeticOf(a.equipped.title);
  return `${title ? `<p class="ptitle">${e(title.name[v.lang])}</p>` : ""}<h1${color ? ` style="${colorCss(color)}"` : ""}>${e(a.displayName)}</h1>`;
}

interface Base {
  lang: Lang;
  origin: string;
  /** Giriş yapılmışsa sağ üstte kullanıcı. */
  me?: Account | null;
  /** Sayfanın adresi: dil değişince burada kalınır; verilmezse ana sayfa. */
  path?: string;
}

export function page(
  b: Base,
  title: string,
  body: string,
  script?: { nonce: string; code: string },
  scene = true,
  extraStyle = "",
  /** 3B bahçe kapısı (`public/site/kapi.js`); açılamazsa çizim gece sahnesi kalır. */
  gate = false,
): string {
  const nonce = script?.nonce ?? newNonce();
  return layout(
    b.lang,
    { title: `${title} • Cubby`, desc: title, url: b.origin, image: `${b.origin}/icon.png`, noindex: true },
    { style: STYLE + (scene ? SCENE_CSS + SCENE_STYLE : "") + (gate ? KOPRU_CSS + GATE_STYLE : "") + extraStyle, user: headerUser(b.me), path: b.path, script, plain: true, ...(gate && { headExtra: kopruHead(nonce) }) },
    scene ? `<div class="auth">${gate ? kopruHtml(nonce, "kapi") : ""}${sceneHtml("night", b.lang)}<main class="page narrow">${body}</main></div>` : `<main class="page narrow wide">${body}</main>`,
  );
}

/** Giriş ve ona bağlı sayfaların biçemi; sahnenin kendisi `scene.ts`te. */
const SCENE_STYLE = `
.methods{position:relative}
.pwtoggle{position:absolute;width:1px;height:1px;opacity:0;pointer-events:none}
.via-pw{display:none}
.methods:has(.pwtoggle:checked) .via-code{display:none}
.methods:has(.pwtoggle:checked) .via-pw{display:grid}
.via-code,.via-pw{animation:swap .35s cubic-bezier(.2,.8,.2,1)}
@keyframes swap{from{opacity:0;transform:translateY(8px)}}
.switch{justify-self:start;color:var(--text-2);font-size:14px;font-weight:500;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.switch:hover{color:var(--text)}
.methods:has(.pwtoggle:focus-visible) .switch{outline:2px solid var(--accent);outline-offset:3px;border-radius:4px}
.btn .logo{display:inline-grid;width:20px;height:20px;flex:none}.btn .logo svg{width:20px;height:20px}
.sendbtn,.verifybtn{position:relative;overflow:hidden}
.sendbtn .lbl,.verifybtn .lbl{transition:transform .35s cubic-bezier(.2,.8,.2,1),opacity .25s}
.going{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:10px;transform:translateY(100%);opacity:0;transition:transform .35s cubic-bezier(.2,.8,.2,1),opacity .25s}
.is-going .lbl{transform:translateY(-100%);opacity:0}
.is-going .going{transform:none;opacity:1}
.plane{width:18px;height:18px}
.is-going .plane{animation:fly .85s cubic-bezier(.5,0,.6,1) forwards}
@keyframes fly{0%{transform:translate(0,0) rotate(0)}30%{transform:translate(-4px,3px) rotate(-8deg)}100%{transform:translate(170px,-60px) rotate(12deg) scale(.6);opacity:0}}
.spin{width:16px;height:16px;border:2px solid rgba(21,21,21,.25);border-top-color:#151515;border-radius:50%;animation:rot .7s linear infinite}
@keyframes rot{to{transform:rotate(360deg)}}
.digits{display:block}
.digits span{display:none}
.otp.js .digits{position:relative;display:grid;grid-template-columns:repeat(6,1fr);gap:8px;cursor:text}
.otp.js .digits span{display:grid;place-items:center;aspect-ratio:4/5;border-radius:14px;background:var(--surface-2);color:var(--text);font-size:30px;font-weight:700;animation:drop .5s cubic-bezier(.2,.8,.2,1) both}
.otp.js .digits span:nth-child(2){animation-delay:.05s}.otp.js .digits span:nth-child(3){animation-delay:.1s}.otp.js .digits span:nth-child(4){animation-delay:.15s}.otp.js .digits span:nth-child(5){animation-delay:.2s}.otp.js .digits span:nth-child(6){animation-delay:.25s}
@keyframes drop{from{opacity:0;transform:translateY(-14px)}}
.otp.js .digits span.f{background:var(--surface-3);animation:pop .25s cubic-bezier(.2,.8,.2,1)}
@keyframes pop{50%{transform:scale(1.08)}}
.otp.js .digits span.c{box-shadow:inset 0 0 0 2px var(--accent)}
.otp.js .digits input{position:absolute;inset:0;width:100%;height:100%;opacity:0;font-size:16px}
.otp.is-checking .digits span{background:rgba(108,192,74,.18);color:var(--accent);transition:background .3s,color .3s}
.otp.shake{animation:shake .35s}@keyframes shake{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
.mail{position:relative;width:64px;height:48px;margin-bottom:-4px;animation:land .7s cubic-bezier(.2,.8,.2,1) both}
.mail svg{width:64px;height:48px;filter:drop-shadow(0 8px 16px rgba(0,0,0,.35))}
.mail i{position:absolute;right:-5px;top:-1px;width:16px;height:16px;border-radius:50%;background:#e5484d;box-shadow:0 0 0 3px var(--surface);animation:ping .4s .6s cubic-bezier(.2,.8,.2,1) both}
@keyframes land{from{opacity:0;transform:translate(-60px,-40px) rotate(-14deg)}}
@keyframes ping{from{transform:scale(0)}}
@media (max-width:420px){.otp.js .digits{gap:6px}.otp.js .digits span{font-size:24px;border-radius:12px}}
.auth .card{background:rgba(32,32,32,.9);backdrop-filter:blur(20px) saturate(1.2);border-color:rgba(255,255,255,.08);box-shadow:0 30px 80px rgba(20,10,30,.55)}
`;

/** 3B sahneyle: kart solda, sahne sağda; telefonda sahne üstte, form hemen altında. */
const GATE_STYLE = `
.k3 .auth{min-height:0;overflow:visible}.k3 .auth .scene{display:none}.k3 .auth .k3d{z-index:0}
.k3 .auth>.page.narrow{grid-template-columns:minmax(0,430px);justify-content:start;align-content:center;min-height:100svh;padding:92px var(--m,24px) 56px}
.k3 .sendbtn::before{content:"";position:absolute;inset:0;background:var(--accent);transform:scaleX(0);transform-origin:left}
.k3 .sendbtn .lbl,.k3 .sendbtn .going{z-index:1}.k3 .sendbtn .lbl{position:relative}
.k3 .sendbtn.is-going::before{transform:none;transition:transform .85s cubic-bezier(.3,.1,.3,1)}
.yeni .card{animation:swap .4s cubic-bezier(.2,.8,.2,1)}.yeni h1:focus{outline:none}
@media (prefers-reduced-motion:reduce){.yeni .card{animation:none}}
.k3 .kapi::before{background:linear-gradient(90deg,rgba(12,16,32,.6),rgba(12,16,32,0) 50%)}
@media (max-width:900px){.k3 .k3d.kapi{height:38svh}.k3 .auth>.page.narrow{grid-template-columns:minmax(0,460px);justify-content:center;align-content:start;padding:calc(38svh - 28px) 16px 40px}}
`;

/** Üst çubuktaki kullanıcı çipi. */
const headerUser = (me: Account | null | undefined) => (me ? { handle: me.handle, avatar: avatarUrl(me) } : null);

export const action = (op: string) => `/api/account?op=${op}`;
const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${e(value)}">`;
export const err = (t: AccountText, code: string | null | undefined) => (code ? `<p class="err" role="alert">${e(t.errors[code] ?? t.errors.bad_request)}</p>` : "");

export interface LoginOptions extends Base {
  /** Tekrar giriş (hassas işlem öncesi). */
  again?: boolean;
  providers: Provider[];
  emailOn: boolean;
  error?: string | null;
  email?: string;
  /** Bağlama sayfasından gelindiyse üstte gösterilecek not. */
  context?: string | null;
}

/** Giriş yöntemleri (giriş ve bağlama sayfalarında). */
/** Giriş düğmelerindeki logolar. */
const DISCORD_LOGO = `<svg class="logo" viewBox="0 0 24 24" aria-hidden="true"><path fill="#5865F2" d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.009c.12.1.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>`;
const GOOGLE_LOGO = `<svg class="logo" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FBBC05" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#EA4335" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#34A853" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A11.9 11.9 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#4285F4" d="M43.6 20.1H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>`;
const PLANE = `<svg class="plane" viewBox="0 0 24 24" aria-hidden="true"><path d="M2 11.5 21 3l-6.5 18-3.2-7.3z" fill="currentColor"/><path d="M11.3 13.7 21 3" stroke="#151515" stroke-width="1.4" fill="none"/></svg>`;

/** Giriş yöntemleri (giriş ve bağlama sayfalarında). Kod ↔ parola geçişi yerinde olur (betiksiz). */
function loginMethods(t: AccountText, o: LoginOptions, intent = "login"): string {
  const email = o.emailOn
    ? `<div class="methods">
<input type="checkbox" id="pw" class="pwtoggle"${o.error === "bad_password" ? " checked" : ""} aria-label="${e(t.withPassword)}">
<form class="via-code send" method="post" action="${action("email.send")}">
${hidden("intent", intent)}
<label>${e(t.email)}<input type="email" name="email" required autocomplete="email" placeholder="${e(t.emailPlaceholder)}" value="${e(o.email ?? "")}"></label>
<button class="btn primary full sendbtn" type="submit"><span class="lbl">${e(t.sendCode)}</span><span class="going">${PLANE}${e(t.sending)}</span></button>
<label class="switch" for="pw">${e(t.withPassword)}</label>
</form>
<form class="via-pw" method="post" action="${action("password.login")}">
<label>${e(t.email)}<input type="email" name="email" required autocomplete="username" value="${e(o.email ?? "")}"></label>
<label>${e(t.password)}<input type="password" name="password" required autocomplete="current-password"></label>
<button class="btn primary full" type="submit">${e(t.signIn)}</button>
<label class="switch" for="pw">${e(t.withCode)}</label>
</form>
</div>`
    : `<p class="note">${e(t.emailOff)}</p>`;
  const providers = o.providers
    .map((p) => `<a class="btn full" href="/auth/${p}">${p === "discord" ? DISCORD_LOGO : GOOGLE_LOGO}${e(p === "discord" ? t.withDiscord : t.withGoogle)}</a>`)
    .join("\n");
  return `${email}
<div class="or">${e(t.or)}</div>
${providers}
<a class="btn ghost full" href="/login/app"><span class="logo">${LOGO}</span>${e(t.withApp)}</a>`;
}

/**
 * Giriş betikleri: "Kod gönder" önce kâğıt uçağı uçurur, sonra formu gönderir; kod sayfasında altı
 * hane kutulara dolar, tamamlanınca kendiliğinden doğrulanır. Betiksiz de her şey çalışır.
 */
/**
 * Giriş formları. Sahne açıkken form arkada gönderilir ve dönen sayfanın yalnız kartı alınır: ada kesilmeden sürer
 * (`kapi.js` "cubby:sayfa" olayını dinler). Sahne yoksa, "add"de (`/account` bildirimi ilk istekte okunur) ve ağ
 * hatasında bildiğimiz gönderim.
 */
const AUTH_SCRIPT = String.raw`(()=>{
const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches,root=document.documentElement;
const sahne=()=>root.classList.contains("k3")&&!!document.getElementById("kapi");
const getir=async(url,init,ms,yedek)=>{
  let r,d;
  try{[r]=await Promise.all([fetch(url,init),new Promise((ok)=>setTimeout(ok,reduce?0:ms))]);d=new DOMParser().parseFromString(await r.text(),"text/html");}catch(e){yedek();return;}
  const yeni=d.querySelector(".auth>main"),eski=document.querySelector(".auth>main");
  if(r.redirected&&!d.getElementById("kapi")){location.assign(r.url);return;}
  if(!yeni||!eski){yedek();return;}
  yeni.classList.add("yeni");eski.replaceWith(document.adoptNode(yeni));document.title=d.title;
  history[yeni.querySelector(".err")?"replaceState":"pushState"](null,"",r.redirected||!init?r.url:location.href);
  scrollTo({top:0,behavior:reduce?"auto":"smooth"});
  kur();if(!yeni.contains(document.activeElement)){const b=yeni.querySelector("h1");b.tabIndex=-1;b.focus({preventScroll:true});}
  dispatchEvent(new Event("cubby:sayfa"));
};
const gonder=(f,ms)=>{
  const ekle=f.elements.intent&&f.elements.intent.value==="add";
  if(!sahne()||ekle){setTimeout(()=>f.submit(),reduce?0:ms);return;}
  getir(f.action,{method:"POST",body:new URLSearchParams(new FormData(f))},ms,()=>f.submit());
};
addEventListener("popstate",()=>location.reload());
document.addEventListener("click",(ev)=>{
  const a=ev.target.closest(".auth .card a[href='/login']");
  if(!a||!sahne()||ev.button||ev.ctrlKey||ev.metaKey||ev.shiftKey||ev.altKey)return;
  ev.preventDefault();getir(a.href,undefined,0,()=>location.assign(a.href));
});
const kur=()=>{
document.querySelectorAll("form.send,form.via-pw,form[action$='op=signup']").forEach((f)=>f.addEventListener("submit",(ev)=>{
  ev.preventDefault();if(f.dataset.go)return;f.dataset.go="1";
  const b=f.querySelector(".sendbtn");if(b)b.classList.add("is-going");
  f.querySelector("[type=submit]").setAttribute("aria-busy","true");
  gonder(f,f.matches(".send")?850:f.matches(".via-pw")&&sahne()?600:0);
}));
const otp=document.querySelector("form.otp");if(!otp)return;
const input=otp.querySelector("input[name=code]"),cells=[...otp.querySelectorAll(".digits span")],btn=otp.querySelector(".verifybtn");
otp.classList.add("js");input.setAttribute("maxlength","6");
const render=()=>{const v=input.value,f=document.activeElement===input;cells.forEach((c,i)=>{c.textContent=v[i]||"";c.classList.toggle("f",!!v[i]);c.classList.toggle("c",f&&i===Math.min(v.length,5));});};
let sent=false;
const submit=()=>{if(sent)return;sent=true;otp.classList.add("is-checking");btn.classList.add("is-going");gonder(otp,sahne()?1100:500);};
input.addEventListener("input",()=>{input.value=input.value.replace(/\D/g,"").slice(0,6);render();if(input.value.length===6)submit();});
input.addEventListener("focus",render);input.addEventListener("blur",render);
otp.addEventListener("submit",(ev)=>{ev.preventDefault();if(sent)return;if(input.value.length===6)submit();else{otp.classList.remove("shake");void otp.offsetWidth;otp.classList.add("shake");input.focus();}});
input.focus({preventScroll:true});render();
};
kur();
})();`;

const authScript = () => ({ nonce: newNonce(), code: AUTH_SCRIPT });

export function loginPage(o: LoginOptions): string {
  const t = ACCOUNT_TEXT[o.lang];
  return page(
    { ...o, path: o.again ? "/login/again" : "/login" },
    o.again ? t.againTitle : t.loginTitle,
    `<section class="card">
<h1>${e(o.again ? t.againTitle : t.loginTitle)}</h1>
<p>${e(o.again ? t.againLede : t.loginLede)}</p>
${o.context ? `<p class="note">${e(o.context)}</p>` : ""}
${err(t, o.error)}
${loginMethods(t, o)}
</section>`,
    authScript(),
    true,
    "",
    true,
  );
}

const ENVELOPE = `<div class="mail" aria-hidden="true"><svg viewBox="0 0 64 48"><rect x="2" y="6" width="60" height="40" rx="6" fill="#f2f2f2"/><path d="M4 10l28 20 28-20" fill="none" stroke="#6cc04a" stroke-width="4" stroke-linejoin="round"/></svg><i></i></div>`;

export function codePage(o: Base & { email: string; intent: string; error?: string | null; devCode?: string | null }): string {
  const t = ACCOUNT_TEXT[o.lang];
  return page(
    // Bu sayfa form yanıtıdır, kendi adresi yok: dil değişince girişe dönülür.
    { ...o, path: "/login" },
    t.codeTitle,
    `<section class="card">
${ENVELOPE}
<h1>${e(t.codeTitle)}</h1>
<p>${e(t.codeLede(o.email))}</p>
${o.devCode ? `<p class="note">${e(t.devCode(o.devCode))}</p>` : ""}
${err(t, o.error)}
<form class="otp" method="post" action="${action("email.verify")}">
${hidden("email", o.email)}${hidden("intent", o.intent)}
<label class="digits" for="otp"><span></span><span></span><span></span><span></span><span></span><span></span>
<input id="otp" class="code" type="text" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required autofocus aria-label="${e(t.code)}"></label>
<button class="btn primary full verifybtn" type="submit"><span class="lbl">${e(t.verify)}</span><span class="going"><i class="spin"></i>${e(t.checking)}</span></button>
</form>
<form class="send" method="post" action="${action("email.send")}">
${hidden("email", o.email)}${hidden("intent", o.intent)}
<div class="row"><button class="btn small" type="submit">${e(t.resend)}</button>
<a class="btn small ghost" href="${o.intent === "add" ? "/account" : "/login"}">${e(t.otherEmail)}</a></div>
</form>
</section>`,
    authScript(),
    true,
    "",
    true,
  );
}

function presetPicker(t: AccountText, selected: string, skin: string | null): string {
  const items = Array.from({ length: PRESETS }, (_, n) => {
    const v = `preset:${n}`;
    return `<label><input type="radio" name="avatar" value="${v}"${selected === v ? " checked" : ""} aria-label="${e(t.avatar)} ${n + 1}">${head(presetUrl(n), 44)}</label>`;
  });
  if (skin) items.push(`<label title="${e(t.skinAvatar)}"><input type="radio" name="avatar" value="skin"${selected === "skin" ? " checked" : ""} aria-label="${e(t.skinAvatar)}">${head(skin, 44)}</label>`);
  return `<fieldset style="border:0;margin:0;padding:0"><legend class="hint" style="margin-bottom:6px">${e(t.avatar)}</legend><div class="presets">${items.join("")}</div></fieldset>`;
}

export function signupPage(
  o: Base & {
    who: string;
    name: string;
    handle: string;
    avatar: string;
    withPassword: boolean;
    error?: string | null;
    /** Bu girişle silinmiş, geri getirilebilir hesap. */
    restorable?: { handle: string; deletedAt: number } | null;
  },
): string {
  const t = ACCOUNT_TEXT[o.lang];
  const r = o.restorable;
  return page(
    { ...o, path: "/signup" },
    t.signupTitle,
    `${
      r
        ? `<section class="card">
<h1>${e(t.restoreTitle)}</h1>
<p>${e(t.restoreLede(r.handle, ago(o.lang, r.deletedAt, Math.floor(Date.now() / 1000))))}</p>
<form method="post" action="${action("signup.restore")}"><button class="btn primary full" type="submit">${e(t.restoreButton)}</button></form>
<p class="hint">${e(t.restoreOr)}</p>
</section>
`
        : ""
    }<section class="card">
<h1>${e(t.signupTitle)}</h1>
<p>${e(t.signupLede(o.who))}</p>
${err(t, o.error)}
<form method="post" action="${action("signup")}">
<label>${e(t.displayName)}<input type="text" name="name" maxlength="32" required value="${e(o.name)}"></label>
<label>${e(t.handle)}<span class="handle"><span>@</span><input type="text" name="handle" maxlength="20" required pattern="[a-z0-9_.]{3,20}" autocapitalize="none" spellcheck="false" value="${e(o.handle)}"></span><span class="hint">${e(t.handleHint)}</span></label>
${presetPicker(t, o.avatar, null)}
${
      o.withPassword
        ? `<label>${e(t.passwordOptional)}<input type="password" name="password" minlength="8" autocomplete="new-password"><span class="hint">${e(t.passwordOptionalHint)}</span></label>`
        : ""
    }
<button class="btn primary full" type="submit">${e(t.create)}</button>
</form>
</section>`,
    authScript(),
    true,
    "",
    true,
  );
}

export interface AccountPageView extends Base {
  me: Account;
  friends: FriendsView;
  devices: Device[];
  logins: Login[];
  providers: Provider[];
  emailOn: boolean;
  now: number;
  notice?: string | null;
  error?: string | null;
}

const ICON_PC = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>`;

/** Hesabım (`/account`): solda yapışkan bölüm menüsü, sağda bölümler; profil formunun yanında canlı önizleme. */
export function accountPage(v: AccountPageView): string {
  const t = ACCOUNT_TEXT[v.lang];
  const a = v.me;
  const av = avatarUrl(a);
  const f = v.friends;
  const byKind = new Map(v.logins.map((l) => [l.kind, l]));
  const removeLogin = (l: Login) =>
    `<form method="post" action="${action("login.remove")}">${hidden("id", String(l.id))}<button class="btn small ghost" type="submit">${e(t.remove)}</button></form>`;
  const tile = (kind: string, body: string) => `<div class="meth-it"><b>${e(t.kind[kind] ?? kind)}</b>${body}</div>`;

  const email = byKind.get("email");
  const password = byKind.get("password");
  const tiles = [
    email
      ? tile("email", `<span>${e(email.label)}</span><em>${e(t.connected)}</em>${removeLogin(email)}`)
      : v.emailOn
        ? tile(
            "email",
            `<span>${e(t.notConnected)}</span><form class="send" method="post" action="${action("email.send")}">${hidden("intent", "add")}<input type="email" name="email" required autocomplete="email" placeholder="${e(t.emailPlaceholder)}" aria-label="${e(t.addEmail)}"><button class="btn small" type="submit">${e(t.sendCode)}</button></form>`,
          )
        : "",
    tile(
      "password",
      email
        ? `<span>${e(password ? t.passwordSet : t.notConnected)}</span><form method="post" action="${action("password.set")}"><input type="password" name="password" required minlength="8" autocomplete="new-password" placeholder="${e(t.newPassword)}" aria-label="${e(password ? t.changePassword : t.setPassword)}"><button class="btn small" type="submit">${e(password ? t.changePassword : t.setPassword)}</button></form>${password ? removeLogin(password) : ""}`
        : `<span>${e(t.passwordNeedsEmail)}</span>`,
    ),
    ...v.providers.map((p) => {
      const l = byKind.get(p);
      return tile(
        p,
        l
          ? `<span>${e(l.label)}</span><em>${e(t.connected)}</em>${p === "discord" ? `<a href="/discord">${e(l.shared ? t.discordOn : t.discordOff)}</a>` : ""}${removeLogin(l)}`
          : `<span>${e(t.notConnected)}</span><a class="btn small" href="/auth/${p}/add">${p === "discord" ? DISCORD_LOGO : GOOGLE_LOGO}${e(p === "discord" ? t.connectDiscord : t.connectGoogle)}</a>`,
      );
    }),
  ].join("");

  const devices = v.devices.length
    ? `<div class="card list">${v.devices
        .map(
          (d) =>
            `<div class="it"><span class="dev">${ICON_PC}</span><div><b>${e(d.label)}</b><span>${e(t.lastSeen(ago(v.lang, d.lastSeen, v.now)))}</span></div><div class="r"><form method="post" action="${action("device.remove")}">${hidden("key", d.key)}<button class="btn small ghost" type="submit">${e(t.remove)}</button></form></div></div>`,
        )
        .join("")}</div>`
    : `<div class="card"><p>${e(t.devicesEmpty)}</p></div>`;

  const nav: [string, string, string][] = [
    ["s-profile", t.profile, ""],
    ["s-friends", t.friendsTitle, f.incoming.length ? `<span class="n">${f.incoming.length}</span>` : ""],
    ["s-devices", t.devices, ""],
    ["s-logins", t.logins, ""],
    ["s-delete", t.danger, ""],
  ];

  const body = `<div class="acc">
<nav class="acc-nav" aria-label="${e(t.accountNav)}">
<div class="who">${head(av, 48)}<div><b>${e(a.displayName)}</b><span>@${e(a.handle)}</span></div></div>
${nav.map(([id, label, extra], i) => `<a href="#${id}"${i === 0 ? ' aria-current="true"' : ""}${id === "s-delete" ? ' class="danger"' : ""}>${e(label)}${extra}</a>`).join("\n")}
<form class="out" method="post" action="${action("signout")}"><button type="submit">${e(t.signOut)}</button></form>
</nav>
<div class="acc-main">
<h1>${e(t.accountTitle)}</h1>
<p class="lede">${e(t.accountLede)}</p>
${v.notice ? `<p class="ok" role="status">${e(v.notice)}</p>` : ""}${err(t, v.error)}

<section class="sec" id="s-profile">
<h2>${e(t.profile)}</h2><p>${e(t.profileLede)}</p>
<div class="edit">
<form class="card pform" method="post" action="${action("profile")}">
<label>${e(t.displayName)}<input type="text" name="name" maxlength="32" required value="${e(a.displayName)}"></label>
<label>${e(t.handle)}<span class="handle"><span>@</span><input type="text" name="handle" maxlength="20" required pattern="[a-z0-9_.]{3,20}" autocapitalize="none" spellcheck="false" value="${e(a.handle)}"></span><span class="hint">${e(t.handleHint)}</span></label>
${presetPicker(t, a.avatar, a.avatar === "skin" ? av : null)}
<label class="toggle"><span><b>${e(t.publicProfile)}</b><span>${e(t.publicHint)}</span></span><input class="sw" type="checkbox" name="public" value="1"${a.profilePublic ? " checked" : ""}></label>
<div class="row"><button class="btn primary" type="submit">${e(t.save)}</button></div>
</form>
<div class="prevcol">
<div class="prev" aria-label="${e(t.previewLabel)}">
<div class="c"></div>
<div class="b">${head(av, 72)}<b data-p="name">${e(a.displayName)}</b><span data-p="handle">@${e(a.handle)}</span>
<span class="tag${a.profilePublic ? " on" : ""}" data-p="tag" data-on="${e(t.previewPublic)}" data-off="${e(t.previewPrivate)}">${e(a.profilePublic ? t.previewPublic : t.previewPrivate)}</span>
<p class="url" data-p="url">${e(new URL(v.origin).host)}/u/${e(a.handle)}</p></div>
</div>
<a class="btn small ghost" href="/u/${e(a.handle)}">${e(t.viewProfile)}</a>
</div>
</div>
</section>

${friendsSection(t, v)}

<section class="sec" id="s-devices">
<h2>${e(t.devices)}</h2><p>${e(t.devicesLede)}</p>
${devices}
</section>

<section class="sec" id="s-logins">
<h2>${e(t.logins)}</h2><p>${e(t.loginsLede)}</p>
<div class="meth">${tiles}</div>
</section>

<section class="sec" id="s-delete">
<h2>${e(t.danger)}</h2>
<div class="card danger-card"><h3>${e(t.deleteTitle)}</h3><p>${e(t.deleteText)}</p>
<form class="row" method="post" action="${action("account.delete")}">
<input type="text" name="confirm" required autocomplete="off" placeholder="${e(a.handle)}" aria-label="${e(t.handle)}">
<button class="btn danger" type="submit">${e(t.deleteButton)}</button>
</form></div>
</section>
</div>
</div>`;
  return page({ ...v, path: "/account" }, t.accountTitle, body, { nonce: newNonce(), code: ACCOUNT_SCRIPT }, false, ACCOUNT_STYLE);
}

function friendsSection(t: AccountText, v: AccountPageView): string {
  const f = v.friends;
  const row = (p: { handle: string; name: string; avatar: string }, sub: string, acts = "") =>
    `<div class="it"><a class="person" href="/u/${e(p.handle)}">${head(p.avatar, 44)}<span><b>${e(p.name)}</b><span>${sub}</span></span></a>${acts ? `<div class="r">${acts}</div>` : ""}</div>`;
  const post = (op: string, id: string, label: string, cls = "btn small") =>
    `<form method="post" action="${action(op)}">${hidden("account", id)}<button class="${cls}" type="submit">${e(label)}</button></form>`;
  const presence = (p: FriendsView["friends"][number]) => {
    const s = p.presence;
    if (!s) return `@${e(p.handle)}`;
    return `<em>● ${e(t.presence[s.state] ?? "")}</em>${s.world ? ` · ${e(s.world.name)}` : ""}`;
  };
  const link = `${v.origin}/u/${v.me.handle}/add`;
  const incoming = f.incoming.length
    ? `<div class="card"><h3>${e(t.incomingTitle)}</h3><div class="list">${f.incoming
        .map((p) => row(p, `@${e(p.handle)}`, post("friend.accept", p.id, t.accept, "btn small primary") + post("friend.decline", p.id, t.decline, "btn small ghost")))
        .join("")}</div></div>`
    : "";
  const outgoing = f.outgoing.length
    ? `<h3 class="gap">${e(t.outgoingTitle)}</h3><div class="list">${f.outgoing
        .map((p) => row(p, e(t.sentAgo(ago(v.lang, p.at, v.now))), post("friend.cancel", p.id, t.cancelRequest, "btn small ghost")))
        .join("")}</div>`
    : "";
  const friends = f.friends.length
    ? `<div class="list">${f.friends.map((p) => row(p, presence(p), post("friend.remove", p.id, t.remove, "btn small ghost"))).join("")}</div>`
    : `<p>${e(t.friendsEmpty)}</p>`;
  return `<section class="sec" id="s-friends">
<h2>${e(t.friendsTitle)}</h2><p>${e(t.friendsLede)}</p>
${incoming}
<div class="two">
<div class="card"><h3>${e(t.friendsCount(f.friends.length))}</h3>${friends}</div>
<div class="card"><h3>${e(t.friendLink)}</h3><p>${e(t.friendLinkHint)}</p>
<div class="linkbox"><input class="link" type="text" readonly value="${e(link)}" aria-label="${e(t.friendLink)}"><button class="btn small" type="button" data-copy="${e(link)}" data-done="${e(t.copiedShort)}">${e(t.copy)}</button></div>
${outgoing}
</div>
</div>
</section>`;
}

/** Hesabım: bölüm menüsünü işaretler, önizlemeyi formla eşler, bağlantıyı kopyalar. */
const ACCOUNT_SCRIPT = String.raw`(()=>{
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const links=$$(".acc-nav a[href^='#']");
const io=new IntersectionObserver((es)=>es.forEach((e)=>{if(e.isIntersecting)links.forEach((a)=>a.toggleAttribute("aria-current",a.getAttribute("href")==="#"+e.target.id));}),{rootMargin:"-30% 0px -60% 0px"});
$$(".sec").forEach((s)=>io.observe(s));
const form=$(".pform"),prev=$(".prev");
if(form&&prev){
  const p=(k)=>$("[data-p="+k+"]",prev),url=p("url"),host=url.textContent.split("/u/")[0];
  const sync=()=>{
    const n=form.elements.name.value.trim(),h=form.elements.handle.value.trim().toLowerCase();
    if(n)p("name").textContent=n;
    if(h){p("handle").textContent="@"+h;url.textContent=host+"/u/"+h;}
    const pub=form.elements.public.checked,tag=p("tag");tag.classList.toggle("on",pub);tag.textContent=pub?tag.dataset.on:tag.dataset.off;
    const r=$("input[name=avatar]:checked",form);
    if(r){const bg=r.nextElementSibling.querySelector("i").style.backgroundImage;$$(".head i",prev).forEach((i)=>i.style.backgroundImage=bg);}
  };
  form.addEventListener("input",sync);form.addEventListener("change",sync);
}
$$("[data-copy]").forEach((b)=>b.addEventListener("click",()=>{
  const t=b.textContent;(navigator.clipboard?navigator.clipboard.writeText(b.dataset.copy):Promise.reject()).then(()=>{b.textContent=b.dataset.done;setTimeout(()=>b.textContent=t,1600);},()=>{const i=b.parentElement.querySelector("input");i&&i.select();});
}));
})();`;

const ACCOUNT_STYLE = `
.page.narrow.wide{display:block;max-width:none;padding:0}
.acc{display:grid;grid-template-columns:240px minmax(0,1fr);gap:56px;align-items:start;padding:40px var(--m) 0}
.acc-nav{position:sticky;top:92px;display:grid;gap:2px}
.acc-nav .who{display:flex;gap:12px;align-items:center;padding:8px 10px 20px}
.acc-nav .who .head{border-radius:14px}.acc-nav .who b{display:block;font-size:16px}.acc-nav .who span{color:var(--text-2);font-size:13.5px}
.acc-nav a{position:relative;display:flex;gap:8px;justify-content:space-between;align-items:center;height:42px;padding:0 14px;border-radius:12px;color:var(--text-2);font-weight:550;font-size:15px;text-decoration:none}
.acc-nav a:hover{background:var(--hover);color:var(--text)}
.acc-nav a[aria-current]{background:rgba(255,255,255,.08);color:var(--text)}
.acc-nav a[aria-current]::before{content:"";position:absolute;left:-10px;top:11px;bottom:11px;width:3px;border-radius:2px;background:var(--accent)}
.acc-nav a .n{min-width:20px;height:20px;padding:0 6px;border-radius:10px;background:#e5484d;color:#fff;font-size:12px;display:grid;place-items:center}
.acc-nav a.danger{color:var(--danger)}
.acc-nav .out{display:block;margin-top:18px}
.acc-nav .out button{width:100%;height:42px;padding:0 14px;border:0;border-radius:12px;background:none;color:var(--text-2);font:inherit;font-size:15px;font-weight:550;text-align:left;cursor:pointer}
.acc-nav .out button:hover{background:var(--hover);color:var(--text)}
.acc-main{min-width:0;padding-bottom:40px}
.acc-main h1{font-size:clamp(40px,4vw,60px);line-height:1;letter-spacing:-.035em;font-weight:740}
.acc-main .lede{margin-top:10px;color:var(--text-2);font-size:17px}
.acc-main>.ok,.acc-main>.err{margin-top:18px}
.sec{margin-top:56px;scroll-margin-top:92px}
.sec>h2{margin-bottom:6px;font-size:24px;letter-spacing:-.02em}
.sec>p{margin-bottom:18px;color:var(--text-2);font-size:15.5px}
.sec .card{gap:14px;padding:24px;border-radius:24px}
.sec .card+.card,.sec .card+.two{margin-top:12px}
.card h3{font-size:16px}
.card h3.gap{margin-top:10px}
.edit{display:grid;grid-template-columns:minmax(0,1fr) 340px;gap:16px;align-items:start}
.pform{gap:20px}
.pform input[type=text]{background:var(--surface-2);border-color:transparent}
.pform .handle{background:var(--surface-2);border-color:transparent}
.pform .handle input{background:none}
.presets{gap:10px}
.presets .head{width:48px!important;height:48px!important;border:0!important;border-radius:14px}
.presets input:checked+.head{box-shadow:0 0 0 3px var(--surface),0 0 0 5px var(--accent)}
.toggle{display:flex;grid-template-columns:none;gap:16px;align-items:center;justify-content:space-between;cursor:pointer}
.toggle b{display:block;color:var(--text);font-size:16px;font-weight:600}.toggle>span>span{display:block;margin-top:2px;color:var(--text-2);font-size:14px;font-weight:400}
.sw{appearance:none;position:relative;flex:none;width:52px;height:30px;margin:0;border-radius:15px;background:var(--surface-3);cursor:pointer;transition:background .25s}
.sw::after{content:"";position:absolute;left:3px;top:3px;width:24px;height:24px;border-radius:12px;background:#fff;transition:transform .25s cubic-bezier(.2,.8,.2,1)}
.sw:checked{background:var(--accent)}.sw:checked::after{transform:translateX(22px)}
.sw:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.prevcol{position:sticky;top:92px;display:grid;gap:12px;justify-items:start}
.prev{width:100%;overflow:hidden;border-radius:24px;background:var(--surface)}
.prev .c{height:110px;background:url(/site/kapak.webp) center/cover}
.prev .b{display:grid;justify-items:start;padding:0 20px 20px}
.prev .head{margin-top:-36px;border-radius:20px;box-shadow:0 0 0 5px var(--surface)}
.prev b{margin-top:10px;font-size:22px;letter-spacing:-.01em}
.prev span{color:var(--text-2);font-size:14px}
.prev .tag{margin-top:12px;padding:5px 11px;border-radius:999px;background:var(--surface-3);font-size:12.5px}
.prev .tag.on{background:rgba(108,192,74,.18);color:var(--accent)}
.prev .url{margin-top:12px;color:var(--text-3);font-size:13px}
.two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:12px;align-items:start}
.two>*,.edit>*{min-width:0}
.list{display:grid}
.list .it{display:flex;gap:14px;align-items:center;padding:10px 0}
.list .person{display:flex;gap:14px;align-items:center;min-width:0;color:inherit;text-decoration:none}
.list .person .head{border-radius:12px}
.list b{display:block;font-size:15.5px}.list .it span span,.list .it>div>span{color:var(--text-2);font-size:13.5px}
.list em{color:var(--accent);font-style:normal}
.list .r{display:flex;gap:8px;margin-left:auto}
.dev{display:grid;flex:none;place-items:center;width:44px;height:44px;border-radius:12px;background:var(--surface-3)}.dev svg{width:22px;height:22px}
.linkbox{display:flex;gap:8px;align-items:center;padding:6px 6px 6px 14px;border-radius:14px;background:var(--surface-2)}
.linkbox input.link{flex:1;min-width:0;height:36px;padding:0;border:0;background:none;color:var(--text-2);font-size:14.5px}
.meth{display:grid;grid-template-columns:repeat(2,1fr);gap:12px}
.meth-it{display:flex;flex-direction:column;gap:6px;min-height:140px;padding:20px;border-radius:22px;background:var(--surface)}
.meth-it b{font-size:16px}.meth-it>span{color:var(--text-2);font-size:14px;overflow-wrap:anywhere}
.meth-it em{color:var(--accent);font-style:normal;font-weight:600;font-size:14px}
.meth-it>a:not(.btn){color:var(--text-2);font-size:14px;text-decoration:underline;text-underline-offset:3px}
.meth-it>a:not(.btn):hover{color:var(--text)}
.meth-it form{display:flex;flex-wrap:wrap;gap:8px;margin-top:auto}
.meth-it form input{flex:1;min-width:160px;height:40px;background:var(--surface-2);border-color:transparent}
.meth-it>a.btn{align-self:flex-start;margin-top:auto}
.danger-card{background:rgba(255,107,107,.08)!important}
.danger-card h3{color:var(--danger);font-size:17px}.danger-card p{max-width:60ch;color:var(--text-2);font-size:15px}
.danger-card .row input{flex:1;max-width:320px;height:44px;background:var(--surface-2);border-color:transparent}
@media (max-width:1000px){.edit{grid-template-columns:1fr}.prevcol{position:static}.two,.meth{grid-template-columns:1fr}}
@media (max-width:820px){.acc{grid-template-columns:1fr;gap:24px;padding-top:20px}
.acc-nav{position:sticky;top:68px;z-index:5;display:flex;gap:6px;margin:0 calc(-1 * var(--m));padding:10px var(--m);overflow-x:auto;background:var(--bg);scrollbar-width:none}
.acc-nav .who,.acc-nav .out{display:none}.acc-nav a{flex:none;height:36px;background:var(--surface)}.acc-nav a[aria-current]::before{display:none}
.sec{scroll-margin-top:130px}.list .it{flex-wrap:wrap}}
`;

/** Arkadaş bağlantısı (`/u/ad/add`): istek göndermeden önce onay. */
export function friendAddPage(o: Base & { account: Account; relation: Relation }): string {
  const t = ACCOUNT_TEXT[o.lang];
  const a = o.account;
  const self = o.relation === "self";
  return page(
    { ...o, path: `/u/${a.handle}/add` },
    t.addTitle(a.handle),
    `<section class="card">
<div class="who">${head(avatarUrl(a), 64)}<div><b>${e(a.displayName)}</b><span>@${e(a.handle)}</span></div></div>
<p>${e(self ? t.addSelf : t.addText(a.handle))}</p>
<div class="row">${friendAction(t, a, o.relation)}<a class="btn small ghost" href="/u/${e(a.handle)}">${e(t.seeProfile)}</a></div>
</section>`,
  );
}

export function linkPage(o: Base & { code: string; view: LinkView; login?: LoginOptions; error?: string | null }): string {
  const t = ACCOUNT_TEXT[o.lang];
  const v = o.view;
  let body: string;
  switch (v.state) {
    case "expired":
      body = `<p>${e(t.linkExpired)}</p>`;
      break;
    case "done":
      body = `<p class="ok">${e(t.linkDone)}</p><a class="btn" href="/account">${e(t.toAccount)}</a>`;
      break;
    case "login":
      body = `<p>${e(v.local ? t.linkConvert(v.local.handle) : t.linkLogin(v.label))}</p>${err(t, o.error)}${loginMethods(t, o.login!)}`;
      break;
    case "confirm":
      body = `<p>${e(t.linkConfirm(v.label, o.me!.handle))}</p>${err(t, o.error)}
<form method="post" action="${action("link.confirm")}">${hidden("code", o.code)}<button class="btn primary full" type="submit">${e(t.linkConnect)}</button></form>`;
      break;
    case "choose": {
      const option = (a: Account, keep: string, caption: string) => `<div class="choice">${head(avatarUrl(a), 44)}<div><b>${e(a.displayName)}</b><br><small class="hint">@${e(a.handle)} · ${e(caption)}</small></div>
<form method="post" action="${action("link.confirm")}">${hidden("code", o.code)}${hidden("keep", keep)}<button class="btn small" type="submit">${e(t.keepThis)}</button></form></div>`;
      body = `<h2>${e(t.linkChoose)}</h2><p>${e(t.linkChooseText)}</p>${err(t, o.error)}
<div class="choices">${option(v.local, "local", t.linkLocal)}${option(o.me!, "web", t.linkWeb)}</div>`;
      break;
    }
  }
  return page({ ...o, path: `/link/${encodeURIComponent(o.code)}` }, t.linkTitle, `<section class="card"><h1>${e(t.linkTitle)}</h1>${body}</section>`, undefined, true, "", true);
}

export function appLoginPage(o: Base & { code: string; nonce: string }): string {
  const t = ACCOUNT_TEXT[o.lang];
  const script = `(()=>{const s=document.getElementById("s");let n=0;const tick=async()=>{try{const r=await fetch(${JSON.stringify(
    action("applogin.poll"),
  )},{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:"code=${o.code}"});const j=await r.json();
if(j.status==="done"){location.href="/login";return}if(j.status==="expired"){s.textContent=${JSON.stringify(t.appExpired)};document.getElementById("again").hidden=false;return}}catch(e){}
if(++n<240)setTimeout(tick,2500)};setTimeout(tick,2500)})();`;
  return page(
    { ...o, path: "/login/app" },
    t.appTitle,
    `<section class="card">
<h1>${e(t.appTitle)}</h1>
<p>${e(t.appLede)}</p>
${cells(o.code)}
<p id="s" role="status">${e(t.appWaiting)}</p>
<div class="row"><a class="btn small" id="again" href="/login/app" hidden>${e(t.newCode)}</a><a class="btn small ghost" href="/login">${e(t.back)}</a></div>
</section>`,
    { nonce: o.nonce, code: script },
    true,
    "",
    true,
  );
}

/** `actionsHtml` önceden kaçışlanmış olmalı (ör. `friendAction`). */
export function messageCard(o: Base, title: string, text: string, link?: { href: string; label: string }, actionsHtml = ""): string {
  const acts = actionsHtml ? `<div class="row">${actionsHtml}</div>` : "";
  return page(
    o,
    title,
    `<section class="card"><h1>${e(title)}</h1><p>${e(text)}</p>${link ? `<a class="btn" href="${e(link.href)}">${e(link.label)}</a>` : ""}${acts}</section>`,
  );
}

const PROFILE_STYLE = `
.prof{width:100%;max-width:1168px;margin:0 auto;padding:0 24px 32px}
.pcover{position:relative;height:clamp(220px,26vw,320px);overflow:hidden;border-radius:28px;background:var(--surface)}
.pcover img{width:100%;height:100%;object-fit:cover}
.pcover::after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,var(--bg) 0,rgba(32,32,32,.15) 50%,transparent)}
.pcover .live{position:absolute;z-index:1;right:20px;top:20px;display:flex;gap:10px;align-items:center;padding:8px 16px 8px 12px;border-radius:999px;background:rgba(20,20,20,.75);backdrop-filter:blur(14px);font-size:14px}
.pcover .live i{width:10px;height:10px;border-radius:5px;background:var(--accent);box-shadow:0 0 0 4px rgba(108,192,74,.25)}
.priv .pcover img{filter:blur(24px) saturate(.6);transform:scale(1.2)}
.phead{position:relative;z-index:2;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:28px;align-items:end;margin:-84px 0 0;padding:0 32px}
.phead .head{border-radius:32px;box-shadow:0 0 0 6px var(--bg)}
.fhead{position:relative;display:inline-block;line-height:0}.fhead .head{box-shadow:none}
.fhead .frame{position:absolute;inset:-14.3%;pointer-events:none}.fhead .frame svg{width:100%;height:100%;overflow:visible}
.ptitle{margin-bottom:6px;color:var(--text-2);font-size:13px;font-weight:650;letter-spacing:.08em;text-transform:uppercase}
.phead h1{font-size:clamp(34px,3.6vw,52px);line-height:1;letter-spacing:-.035em;font-weight:760;overflow-wrap:anywhere}
.phead .h{margin-top:8px;color:var(--text-2);font-size:16px}.phead .h b{color:var(--text);font-weight:600}
.pstats{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:10px;color:var(--text-2);font-size:15px}
.pstats b{color:var(--text);font-weight:700}
.phead .acts{display:flex;flex-wrap:wrap;gap:10px;padding-bottom:6px}
.pill{display:inline-flex;align-items:center;height:var(--h-lg);padding:0 20px;border-radius:999px;background:var(--surface-2);color:var(--text-2);font-size:15px;font-weight:600}
.pill.on{background:rgba(108,192,74,.16);color:var(--accent)}
.pnote{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;margin-top:28px;padding:14px 16px 14px 22px;border-radius:18px;background:var(--surface);color:var(--text-2)}
.pgrid{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:32px;align-items:start;margin-top:56px}
.pgrid.solo{grid-template-columns:minmax(0,1fr)}
.pgrid h2{margin-bottom:14px;font-size:24px;letter-spacing:-.02em}
.pgrid aside{position:sticky;top:88px}
.pgrid .empty{padding:28px;border-radius:24px;background:var(--surface);color:var(--text-2)}
.worlds{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}
.wc{overflow:hidden;border-radius:24px;background:var(--surface)}
.wc .im{position:relative;height:170px;background:var(--surface-2)}
.wc .im img{width:100%;height:100%;object-fit:cover}
.wc .im.none{background:radial-gradient(circle at 30% 20%,rgba(108,192,74,.18),transparent 60%),var(--surface-2) url(/icon.png) center/48px no-repeat}
.wc .badge{position:absolute;left:14px;top:14px;padding:6px 12px;border-radius:999px;background:rgba(20,20,20,.8);backdrop-filter:blur(10px);color:var(--text-2);font-size:13px;font-weight:600}
.wc .badge.open{color:var(--accent)}
.wc .bd{display:flex;gap:12px;align-items:center;padding:16px 18px 18px}
.wc .bd>div{min-width:0}
.wc b{display:block;font-size:17px}.wc span{color:var(--text-2);font-size:13.5px}
.wc .btn{flex:none;margin-left:auto}
.side-card{padding:22px;border-radius:24px;background:var(--surface)}
.side-card+.side-card{margin-top:14px}
.side-card h3{margin-bottom:12px;font-size:17px}
.side-card p{color:var(--text-2);font-size:15.5px;line-height:1.6}
.side-card .btn{margin-top:16px}
.fr{display:flex;gap:12px;align-items:center;padding:7px 0;color:inherit;text-decoration:none}
.fr .head{border-radius:12px}.fr b{display:block;font-size:15px}.fr span{color:var(--text-2);font-size:13.5px}
.more{margin-top:6px;color:var(--text-2);font-size:13.5px}
.lockcard{max-width:620px;margin:64px auto 0;padding:40px;border-radius:28px;background:var(--surface);text-align:center}
.lockcard .ic{display:grid;place-items:center;width:64px;height:64px;margin:0 auto 18px;border-radius:20px;background:var(--surface-3)}
.lockcard h2{font-size:30px;letter-spacing:-.02em}.lockcard p{margin-top:10px;color:var(--text-2);font-size:17px}
.lockcard .acts{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:22px}
@media (max-width:900px){
.prof{padding:0 12px 24px}
.pcover{height:30vh;min-height:200px;border-radius:24px}
.phead{grid-template-columns:1fr;gap:14px;margin-top:-72px;padding:0 8px}
.phead .head{width:112px!important;height:112px!important;border-radius:28px}
.pgrid{grid-template-columns:1fr;gap:36px;margin-top:44px}.pgrid aside{position:static}
.prof>.shelf,.prof>.cab,.prof>.pgrid,.prof>.pnote{margin-left:8px;margin-right:8px}
.wc .im{height:170px}
.lockcard{margin:40px 20px 0;padding:28px}}
.k3 .k3d.ada{height:90svh}
.k3 .prof{max-width:none;padding:0 var(--m,24px) 32px}
.k3 .pcover{position:absolute;z-index:1;inset:92px auto auto var(--m,24px);height:auto;min-height:0;overflow:visible;border-radius:0;background:none}
.k3 .pcover img,.k3 .pcover::after{display:none}.k3 .pcover .live{position:static}
.k3 .phead{grid-template-columns:minmax(0,1fr);gap:18px;align-content:center;justify-items:start;width:min(46%,540px);min-height:max(500px,calc(90svh - 90px));margin:0;padding:92px 0 24px}
.k3 .phead .head{width:104px!important;height:104px!important;border-radius:24px;box-shadow:none}.k3 .fhead{margin:14px 0 12px 14px}.k3 .phead h1{font-size:clamp(38px,4.6vw,68px);text-shadow:0 2px 24px rgba(0,0,0,.3)}
.k3 .phead .h,.k3 .phead .ptitle,.k3 .pstats{color:rgba(255,255,255,.84)}
.k3 .shelf,.k3 .priv .lockcard{margin-top:0}.k3 .priv .shelf+.lockcard{margin-top:40px}
.k-amb{position:absolute;left:0;top:0;width:40px;opacity:0;transition:opacity .4s}.k-amb.on{opacity:1}.k-amb .emb{display:block}
.k-ad.acik::before{content:"";display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:4px;background:var(--accent)}
@media (max-width:900px){.k3 .k3d.ada{height:50svh}.k3 .phead{width:auto;min-height:0;padding:calc(50svh - 36px) 8px 32px}.k3 .phead .head{width:84px!important;height:84px!important;border-radius:20px}.k3 .pcover{top:calc(50svh - 88px);left:20px}.k3 .prof{padding:0 12px 24px}.k-amb{width:24px}.ada .k-ad{font-size:11px;padding:1px 6px}.ada .dun{display:none}}
`;

export interface ProfileView extends Base {
  account: Account;
  /** Gizli profili sahibi görüyor. */
  own: boolean;
  worlds: { code: string; preview: InvitePreview }[];
  /** Bakanla ilişki; girişsizse null. */
  relation: Relation | null;
  friendCount?: number;
  /** Bakanla ortak arkadaşlar (en çok 6) ve toplamı. */
  mutual?: Person[];
  mutualCount?: number;
  /** Kupalar ve rozetler; yoksa vitrin ve kupa dolabı görünmez. */
  emblems?: EmblemState | null;
}

export type Relation = "self" | "friends" | "sent" | "received" | "none";

/** Profildeki arkadaşlık düğmesi (ilişkiye göre). */
export function friendAction(t: AccountText, a: Pick<Account, "id" | "handle">, relation: Relation | null): string {
  switch (relation) {
    case null:
      return `<a class="btn small primary" href="/u/${e(a.handle)}/add">${e(t.addFriend)}</a>`;
    case "none":
      return `<form method="post" action="${action("friend.request")}">${hidden("handle", a.handle)}<button class="btn small primary" type="submit">${e(t.addFriend)}</button></form>`;
    case "received":
      return `<form method="post" action="${action("friend.accept")}">${hidden("account", a.id)}${hidden("back", a.handle)}<button class="btn small primary" type="submit">${e(t.acceptRequest)}</button></form>`;
    case "sent":
      return `<span class="pill">${e(t.requestSent)}</span>`;
    case "friends":
      return `<span class="pill on">${e(t.alreadyFriends)}</span>`;
    case "self":
      return "";
  }
}

/** Profil sayfalarının betiği: "Paylaş" telefonda paylaşım menüsünü açar, masaüstünde bağlantıyı kopyalar. */
/** Paylaş düğmesi; adres çubuğundan kopyalanan bağlantı da `/u/ad` olsun diye `/@ad` yerinde düzeltilir. */
const SHARE_SCRIPT = String.raw`(()=>{if(location.pathname.startsWith("/@"))history.replaceState(null,"","/u/"+location.pathname.slice(2)+location.search+location.hash);document.querySelectorAll("[data-share]").forEach((b)=>b.addEventListener("click",async()=>{
const url=b.dataset.share,t=b.textContent;
try{if(navigator.share&&matchMedia("(pointer:coarse)").matches){await navigator.share({url});return;}await navigator.clipboard.writeText(url);b.textContent=b.dataset.done;setTimeout(()=>b.textContent=t,1800);}catch(e){}
}));})();`;

/** 3B adanın bilgileri (`public/site/ada.js`); yalnız sayfada zaten görünenler, gizli profilde yalnız ad, yüz ve renk. */
interface AdaView {
  /** Adanın tohumu: kullanıcı adı. */
  ad_: string;
  ad: string;
  yuz: string;
  renk: string[] | null;
  gizli: boolean;
  /** Kupa derecelerine göre adanın büyüklüğü, 0–3. */
  boy: number;
  /** Bakan kişinin yüzü; kendi profilinde ya da girişsizse yok. */
  ben: string | null;
  ortak: { ad: string; yuz: string }[];
  /** Öne gelen ilk: kapak seçilen, sonra açık olanlar. */
  dunyalar: { ad: string; acik: boolean }[];
}

const adaBase = (a: Account): AdaView => ({
  ad_: a.handle, ad: a.displayName, yuz: avatarUrl(a), renk: (cosmeticOf(a.equipped.color) as ColorDef | undefined)?.colors ?? null,
  gizli: true, boy: 0, ben: null, ortak: [], dunyalar: [],
});

function profileShell(v: Base, head_: { title: string; desc: string; url: string; noindex: boolean }, body: string, ada: AdaView): string {
  const nonce = newNonce();
  return layout(
    v.lang,
    { ...head_, image: `${v.origin}/icon.png` },
    { style: STYLE + KOPRU_CSS + PROFILE_STYLE + EMBLEM_STYLE + COSMETIC_STYLE, user: headerUser(v.me), path: new URL(head_.url).pathname, plain: true, headExtra: kopruHead(nonce), script: { nonce, code: SHARE_SCRIPT } },
    `${kopruHtml(nonce, "ada")}<script type="application/json" id="adata">${JSON.stringify(ada).replace(/</g, "\\u003c")}</script>${body}`,
  );
}

const shareButton = (t: AccountText, url: string) =>
  `<button class="btn ghost" type="button" data-share="${e(url)}" data-done="${e(t.copied)}">${e(t.share)}</button>`;

/** Herkese açık profil (`/u/ad`; `/@ad` da açılır). Gizliyse yalnız sahibi görür; başkasına `privateProfilePage`. */
export function profilePage(v: ProfileView): string {
  const t = ACCOUNT_TEXT[v.lang];
  const a = v.account;
  const url = `${v.origin}/u/${a.handle}`;
  const when = new Intl.DateTimeFormat(v.lang, { month: "long", year: "numeric" }).format(new Date(a.createdAt * 1000));
  const lines = v.worlds.map((w) => statusLine(v.lang, w.preview.status, w.preview.shared));
  const liveAt = lines.findIndex((l) => l?.state === "open");
  const live = liveAt >= 0 ? v.worlds[liveAt] : null;
  // Kapak: sahibinin seçtiği dünya, yoksa açık olan, yoksa kapağı olan ilk dünya.
  const chosen = v.worlds.find((w) => w.code === a.profileCover && w.preview.cover);
  const cover = (chosen ?? live ?? v.worlds.find((w) => w.preview.cover))?.preview.cover ?? "/site/kapak.webp";

  const worlds = v.worlds.length
    ? `<div class="worlds">${v.worlds
        .map(({ code, preview: w }, i) => {
          const line = lines[i];
          return `<article class="wc"><div class="im${w.cover ? "" : " none"}">${w.cover ? `<img src="${e(w.cover)}" alt="" loading="lazy">` : ""}${
            line ? `<span class="badge ${line.state}">${line.state === "open" ? `● ${e(line.text)}` : e(INVITE_TEXT[v.lang].statusClosedShort)}</span>` : ""
          }</div><div class="bd"><div><b>${e(w.world)}</b><span>${e(w.tech)}</span></div><a class="btn small" href="/join/${e(code)}">${e(t.joinWorld)}</a></div></article>`;
        })
        .join("")}</div>`
    : `<p class="empty">${e(t.noWorlds)}</p>`;

  const mutual = v.mutual ?? [];
  const mutualCount = v.mutualCount ?? mutual.length;
  const aside = [
    mutual.length
      ? `<div class="side-card"><h3>${e(t.mutualTitle)}</h3>${mutual
          .map((p) => `<a class="fr" href="/u/${e(p.handle)}">${head(p.avatar, 40)}<div><b>${e(p.name)}</b><span>@${e(p.handle)}</span></div></a>`)
          .join("")}${mutualCount > mutual.length ? `<p class="more">${e(t.mutualMore(mutualCount - mutual.length))}</p>` : ""}</div>`
      : "",
    v.own
      ? ""
      : `<div class="side-card"><h3>${e(t.whatIsTitle)}</h3><p>${e(t.whatIsText(a.displayName))}</p><a class="btn small" href="${DOWNLOAD_PATH}">${e(t.downloadCubby)}</a></div>`,
  ].join("");

  const stats: [string, string][] = [
    [String(v.friendCount ?? 0), t.statFriends],
    [String(v.worlds.length), t.statWorlds],
    ...(v.me && !v.own ? ([[String(mutualCount), t.statMutual]] as [string, string][]) : []),
    ...(v.emblems && tiersGot(v.emblems) > 0 ? ([[`${tiersGot(v.emblems)}/${tiersAll}`, t.statTiers]] as [string, string][]) : []),
  ];

  const acts = v.own
    ? `<a class="btn ghost" href="/account">${e(t.toAccount)}</a>`
    : friendAction(t, a, v.relation).replace(/btn small primary/g, "btn primary");

  const tiers = v.emblems ? tiersGot(v.emblems) : 0;
  const onde = (i: number) => (v.worlds[i]!.code === a.profileCover ? 2 : 0) + (lines[i]?.state === "open" ? 1 : 0);
  const ada: AdaView = {
    ...adaBase(a),
    gizli: false,
    boy: [4, 12, 24].filter((n) => tiers >= n).length,
    ben: v.me && !v.own ? avatarUrl(v.me) : null,
    ortak: mutual.slice(0, 3).map((p) => ({ ad: p.name, yuz: p.avatar })),
    dunyalar: v.worlds.map((_, i) => i).sort((x, y) => onde(y) - onde(x) || x - y).slice(0, 3).map((i) => ({ ad: v.worlds[i]!.preview.world, acik: lines[i]?.state === "open" })),
  };

  return profileShell(
    v,
    { title: `${a.displayName} (@${a.handle}) · Cubby`, desc: t.profileDesc(a.displayName), url, noindex: !a.profilePublic },
    `<main class="prof">
<div class="pcover"><img src="${e(cover)}" alt="">${live ? `<span class="live"><i></i>${e(live.preview.world)} · ${e(lines[liveAt]!.text)}</span>` : ""}</div>
<section class="phead">${framedHead(a, 136)}<div>${nameHtml(v, a)}<p class="h"><b>@${e(a.handle)}</b> · ${e(t.joined(when))}</p>
<p class="pstats">${stats.map(([n, label]) => `<span><b>${n}</b> ${e(label)}</span>`).join("")}</p></div>
<div class="acts">${acts}${shareButton(t, url)}</div></section>
${
  v.own && !a.profilePublic
    ? `<div class="pnote"><span>${e(t.profileOwnPrivate)}</span><form method="post" action="${action("profile.public")}"><button class="btn small primary" type="submit">${e(t.makePublic)}</button></form></div>`
    : ""
}
${v.emblems ? shelfHtml(v.lang, v.emblems) : ""}
<section class="pgrid${aside ? "" : " solo"}">
<div><h2>${e(t.worldsTitle)}</h2>${worlds}</div>
${aside ? `<aside>${aside}</aside>` : ""}
</section>
${v.emblems ? cabinetHtml(v.lang, v.emblems) : ""}
</main>`,
    ada,
  );
}

const LOCK = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="4" y="10" width="16" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>`;

/** Gizli profil (başkası bakıyor): bulanık kapak, ad ve yüz, kilit kartı ve arkadaşlık isteği. */
export function privateProfilePage(v: Base & { account: Account; relation: Relation | null; emblems?: EmblemState | null }): string {
  const t = ACCOUNT_TEXT[v.lang];
  const a = v.account;
  const action_ = friendAction(t, a, v.relation);
  return profileShell(
    v,
    { title: `${a.displayName} (@${a.handle}) · Cubby`, desc: t.profilePrivateTitle, url: `${v.origin}/u/${a.handle}`, noindex: true },
    `<main class="prof priv">
<div class="pcover"><img src="/site/kapak.webp" alt=""></div>
<section class="phead">${framedHead(a, 136)}<div>${nameHtml(v, a)}<p class="h"><b>@${e(a.handle)}</b></p></div><div class="acts">${action_.replace(/btn small primary/g, "btn primary")}</div></section>
${v.emblems ? shelfHtml(v.lang, v.emblems, false) : ""}
<div class="lockcard"><div class="ic">${LOCK}</div><h2>${e(t.profilePrivateTitle)}</h2><p>${e(t.privateText(a.displayName))}</p>
<div class="acts"><a class="btn ghost" href="/">${e(t.whatIsTitle)}</a></div></div>
</main>`,
    adaBase(a),
  );
}
