/**
 * Hesap sayfaları: giriş, kod, kayıt, hesabım, bağlama ve "uygulamayla gir". Sunucuda üretilir,
 * formlarla çalışır (betik yalnız "uygulamayla gir" sayfasında onayı beklemek için). Formlar
 * `/api/account?op=…`'a gider.
 */

import type { Account, Device } from "./accounts.js";
import { ACCOUNT_TEXT, ago, type AccountText } from "./account-text.js";
import { avatarUrl, presetUrl } from "./avatar.js";
import { PRESETS } from "./handle.js";
import { cells, escapeHtml as e, layout, statusLine } from "./html.js";
import type { Lang } from "./i18n.js";
import type { Login } from "./logins.js";
import type { Provider } from "./oauth.js";
import type { FriendsView } from "./friends.js";
import type { InvitePreview } from "./preview.js";
import type { LinkView } from "./web-auth.js";

const STYLE = `
.page.narrow{grid-template-columns:minmax(0,460px);justify-content:center;align-items:start;padding-top:6vh}
.card{display:grid;gap:18px;padding:28px;border:1px solid var(--line);border-radius:24px;background:var(--glass);backdrop-filter:blur(18px) saturate(1.2);box-shadow:0 12px 40px rgba(0,0,0,.3)}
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
.err{padding:10px 12px;border-radius:12px;background:rgba(240,80,76,.14);color:#ff8a80;font-size:14px}
.ok{padding:10px 12px;border-radius:12px;background:rgba(108,192,74,.14);color:var(--accent);font-size:14px}
.note{padding:10px 12px;border-radius:12px;background:rgba(255,255,255,.05);color:var(--text-2);font-size:14px}
.head{position:relative;display:inline-block;flex:none;overflow:hidden;border-radius:22%;background:#2a2a2a}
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
.btn.ghost{background:none}
.btn.danger{border-color:rgba(240,80,76,.4);color:#ff8a80}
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
.mini{display:flex;justify-content:center;padding:28px 0 36px;font-size:13px}
.mini a{color:var(--text-3);text-decoration:none}
.mini a:hover{color:var(--text-2)}
@media (max-width:520px){.card{padding:20px}}
`;

/** Skin'in yüzü ve şapka katmanı; `url` 64×64 skin. */
export function head(url: string, size: number): string {
  const bg = `background-image:url('${e(url)}')`;
  return `<span class="head" style="width:${size}px;height:${size}px"><i style="${bg}"></i><i style="${bg}"></i></span>`;
}

export { avatarUrl, presetUrl };

interface Base {
  lang: Lang;
  origin: string;
  /** Giriş yapılmışsa sağ üstte kullanıcı. */
  me?: Account | null;
}

function page(b: Base, title: string, body: string, script?: { nonce: string; code: string }): string {
  const topHtml = b.me
    ? `<a class="user" href="/account">${head(avatarUrl(b.me), 28)} @${e(b.me.handle)}</a>`
    : "";
  return layout(
    b.lang,
    { title: `${title} — Cubby`, desc: title, url: b.origin, image: `${b.origin}/icon.png`, noindex: true },
    { style: STYLE, topHtml, script },
    `<main class="page narrow">${body}</main>${footer(b.lang)}`,
  );
}

const footer = (lang: Lang) => `<footer class="mini"><a href="/privacy">${e(ACCOUNT_TEXT[lang].privacy)}</a></footer>`;

const action = (op: string) => `/api/account?op=${op}`;
const hidden = (name: string, value: string) => `<input type="hidden" name="${name}" value="${e(value)}">`;
const err = (t: AccountText, code: string | null | undefined) => (code ? `<p class="err" role="alert">${e(t.errors[code] ?? t.errors.bad_request)}</p>` : "");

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
function loginMethods(t: AccountText, o: LoginOptions, intent = "login"): string {
  const email = o.emailOn
    ? `<form method="post" action="${action("email.send")}">
${hidden("intent", intent)}
<label>${e(t.email)}<input type="email" name="email" required autocomplete="email" placeholder="${e(t.emailPlaceholder)}" value="${e(o.email ?? "")}"></label>
<button class="btn primary full" type="submit">${e(t.sendCode)}</button>
</form>
<details${o.error === "bad_password" ? " open" : ""}><summary>${e(t.withPassword)}</summary>
<form method="post" action="${action("password.login")}">
<label>${e(t.email)}<input type="email" name="email" required autocomplete="username" value="${e(o.email ?? "")}"></label>
<label>${e(t.password)}<input type="password" name="password" required autocomplete="current-password"></label>
<button class="btn full" type="submit">${e(t.signIn)}</button>
</form></details>`
    : `<p class="note">${e(t.emailOff)}</p>`;
  const providers = o.providers
    .map((p) => `<a class="btn full" href="/auth/${p}">${e(p === "discord" ? t.withDiscord : t.withGoogle)}</a>`)
    .join("\n");
  return `${email}
<div class="or">${e(t.or)}</div>
${providers}
<a class="btn ghost full" href="/login/app">${e(t.withApp)}</a>`;
}

export function loginPage(o: LoginOptions): string {
  const t = ACCOUNT_TEXT[o.lang];
  return page(
    o,
    o.again ? t.againTitle : t.loginTitle,
    `<section class="card">
<h1>${e(o.again ? t.againTitle : t.loginTitle)}</h1>
<p>${e(o.again ? t.againLede : t.loginLede)}</p>
${o.context ? `<p class="note">${e(o.context)}</p>` : ""}
${err(t, o.error)}
${loginMethods(t, o)}
</section>`,
  );
}

export function codePage(o: Base & { email: string; intent: string; error?: string | null; devCode?: string | null }): string {
  const t = ACCOUNT_TEXT[o.lang];
  return page(
    o,
    t.codeTitle,
    `<section class="card">
<h1>${e(t.codeTitle)}</h1>
<p>${e(t.codeLede(o.email))}</p>
${o.devCode ? `<p class="note">${e(t.devCode(o.devCode))}</p>` : ""}
${err(t, o.error)}
<form method="post" action="${action("email.verify")}">
${hidden("email", o.email)}${hidden("intent", o.intent)}
<label>${e(t.code)}<input class="code" type="text" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required autofocus></label>
<button class="btn primary full" type="submit">${e(t.verify)}</button>
</form>
<form method="post" action="${action("email.send")}">
${hidden("email", o.email)}${hidden("intent", o.intent)}
<div class="row"><button class="btn small" type="submit">${e(t.resend)}</button>
<a class="btn small ghost" href="${o.intent === "add" ? "/account" : "/login"}">${e(t.otherEmail)}</a></div>
</form>
</section>`,
  );
}

function presetPicker(t: AccountText, selected: string, skin: string | null): string {
  const items = Array.from({ length: PRESETS }, (_, n) => {
    const v = `preset:${n}`;
    return `<label><input type="radio" name="avatar" value="${v}"${selected === v ? " checked" : ""}>${head(presetUrl(n), 44)}</label>`;
  });
  if (skin) items.push(`<label title="${e(t.skinAvatar)}"><input type="radio" name="avatar" value="skin"${selected === "skin" ? " checked" : ""}>${head(skin, 44)}</label>`);
  return `<fieldset style="border:0;margin:0;padding:0"><legend class="hint" style="margin-bottom:6px">${e(t.avatar)}</legend><div class="presets">${items.join("")}</div></fieldset>`;
}

export function signupPage(
  o: Base & { who: string; name: string; handle: string; avatar: string; withPassword: boolean; error?: string | null },
): string {
  const t = ACCOUNT_TEXT[o.lang];
  return page(
    o,
    t.signupTitle,
    `<section class="card">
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

export function accountPage(v: AccountPageView): string {
  const t = ACCOUNT_TEXT[v.lang];
  const a = v.me;
  const hasEmail = v.logins.some((l) => l.kind === "email");
  const hasPassword = v.logins.some((l) => l.kind === "password");
  const linked = new Set(v.logins.map((l) => l.kind));

  const devices = v.devices.length
    ? `<ul class="rows">${v.devices
        .map(
          (d) => `<li><div><b>${e(d.label)}</b><small>${e(t.lastSeen(ago(v.lang, d.lastSeen, v.now)))}</small></div>
<form method="post" action="${action("device.remove")}">${hidden("key", d.key)}<button class="btn small ghost" type="submit">${e(t.remove)}</button></form></li>`,
        )
        .join("")}</ul>`
    : `<p>${e(t.devicesEmpty)}</p>`;

  const logins = `<ul class="rows">${v.logins
    .map(
      (l) => `<li><div><b>${e(t.kind[l.kind] ?? l.kind)}</b><small>${e(l.kind === "password" ? t.passwordSet : l.label)}</small></div>
<form method="post" action="${action("login.remove")}">${hidden("id", String(l.id))}<button class="btn small ghost" type="submit">${e(t.remove)}</button></form></li>`,
    )
    .join("")}</ul>`;

  const add = [
    v.emailOn && !hasEmail
      ? `<form method="post" action="${action("email.send")}">${hidden("intent", "add")}
<label>${e(t.addEmail)}<input type="email" name="email" required autocomplete="email" placeholder="${e(t.emailPlaceholder)}"></label>
<button class="btn small" type="submit">${e(t.sendCode)}</button></form>`
      : "",
    hasEmail
      ? `<form method="post" action="${action("password.set")}">
<label>${e(hasPassword ? t.changePassword : t.setPassword)}<input type="password" name="password" required minlength="8" autocomplete="new-password" placeholder="${e(t.newPassword)}"></label>
<button class="btn small" type="submit">${e(t.save)}</button></form>`
      : "",
    `<div class="row">${v.providers
      .filter((p) => !linked.has(p))
      .map((p) => `<a class="btn small" href="/auth/${p}/add">${e(p === "discord" ? t.connectDiscord : t.connectGoogle)}</a>`)
      .join("")}</div>`,
  ].join("\n");

  return page(
    v,
    t.accountTitle,
    `<div class="stack">
<section class="card">
<div class="who">${head(avatarUrl(a), 64)}<div><b>${e(a.displayName)}</b><span>@${e(a.handle)}</span></div></div>
${v.notice ? `<p class="ok" role="status">${e(v.notice)}</p>` : ""}${err(t, v.error)}
<div class="row"><a class="btn small" href="/@${e(a.handle)}">${e(t.viewProfile)}</a><form method="post" action="${action("signout")}"><button class="btn small ghost" type="submit">${e(t.signOut)}</button></form></div>
</section>
<section class="card">
<h2>${e(t.profile)}</h2>
<form method="post" action="${action("profile")}">
<label>${e(t.displayName)}<input type="text" name="name" maxlength="32" required value="${e(a.displayName)}"></label>
<label>${e(t.handle)}<span class="handle"><span>@</span><input type="text" name="handle" maxlength="20" required pattern="[a-z0-9_.]{3,20}" autocapitalize="none" spellcheck="false" value="${e(a.handle)}"></span><span class="hint">${e(t.handleHint)}</span></label>
${presetPicker(t, a.avatar, a.avatar === "skin" ? avatarUrl(a) : null)}
<label class="check"><input type="checkbox" name="public" value="1"${a.profilePublic ? " checked" : ""}><span>${e(t.publicProfile)}<br><span class="hint">${e(t.publicHint)}</span></span></label>
<button class="btn primary" type="submit">${e(t.save)}</button>
</form>
</section>
${friendsSection(t, v)}
<section class="card"><h2>${e(t.devices)}</h2>${devices}</section>
<section class="card"><h2>${e(t.logins)}</h2>${logins}${add}</section>
<section class="card">
<h2>${e(t.danger)}</h2>
<p>${e(t.deleteText)}</p>
<form method="post" action="${action("account.delete")}">
<input type="text" name="confirm" required autocomplete="off" placeholder="${e(a.handle)}" aria-label="${e(t.handle)}">
<button class="btn danger" type="submit">${e(t.deleteButton)}</button>
</form>
</section>
</div>`,
  );
}

function friendsSection(t: AccountText, v: AccountPageView): string {
  const f = v.friends;
  const row = (p: { id: string; handle: string; name: string; avatar: string }, acts: string) =>
    `<li><a class="person user" href="/@${e(p.handle)}">${head(p.avatar, 36)}<span><b>${e(p.name)}</b><small>@${e(p.handle)}</small></span></a><div class="acts">${acts}</div></li>`;
  const post = (op: string, id: string, label: string, cls = "btn small") =>
    `<form method="post" action="${action(op)}">${hidden("account", id)}<button class="${cls}" type="submit">${e(label)}</button></form>`;
  const list = (title: string, items: string[]) => (items.length ? `<h3 class="hint">${e(title)}</h3><ul class="rows">${items.join("")}</ul>` : "");
  const link = `${v.origin}/@${v.me.handle}/add`;
  return `<section class="card" id="friends">
<h2>${e(t.friendsTitle)}</h2>
${list(t.incomingTitle, f.incoming.map((p) => row(p, post("friend.accept", p.id, t.accept, "btn small primary") + post("friend.decline", p.id, t.decline, "btn small ghost"))))}
${
  f.friends.length
    ? `<ul class="rows">${f.friends.map((p) => row(p, post("friend.remove", p.id, t.remove, "btn small ghost"))).join("")}</ul>`
    : `<p>${e(t.friendsEmpty)}</p>`
}
${list(t.outgoingTitle, f.outgoing.map((p) => row(p, post("friend.cancel", p.id, t.cancelRequest, "btn small ghost"))))}
<label>${e(t.friendLink)}<input class="link" type="text" readonly value="${e(link)}"><span class="hint">${e(t.friendLinkHint)}</span></label>
</section>`;
}

/** Arkadaş bağlantısı (`/@ad/add`): istek göndermeden önce onay. */
export function friendAddPage(o: Base & { account: Account; relation: Relation }): string {
  const t = ACCOUNT_TEXT[o.lang];
  const a = o.account;
  const self = o.relation === "self";
  return page(
    o,
    t.addTitle(a.handle),
    `<section class="card">
<div class="who">${head(avatarUrl(a), 64)}<div><b>${e(a.displayName)}</b><span>@${e(a.handle)}</span></div></div>
<p>${e(self ? t.addSelf : t.addText(a.handle))}</p>
<div class="row">${friendAction(t, a, o.relation)}<a class="btn small ghost" href="/@${e(a.handle)}">${e(t.seeProfile)}</a></div>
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
  return page(o, t.linkTitle, `<section class="card"><h1>${e(t.linkTitle)}</h1>${body}</section>`);
}

export function appLoginPage(o: Base & { code: string; nonce: string }): string {
  const t = ACCOUNT_TEXT[o.lang];
  const script = `(()=>{const s=document.getElementById("s");let n=0;const tick=async()=>{try{const r=await fetch(${JSON.stringify(
    action("applogin.poll"),
  )},{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:"code=${o.code}"});const j=await r.json();
if(j.status==="done"){location.href="/login";return}if(j.status==="expired"){s.textContent=${JSON.stringify(t.appExpired)};document.getElementById("again").hidden=false;return}}catch(e){}
if(++n<240)setTimeout(tick,2500)};setTimeout(tick,2500)})();`;
  return page(
    o,
    t.appTitle,
    `<section class="card">
<h1>${e(t.appTitle)}</h1>
<p>${e(t.appLede)}</p>
${cells(o.code)}
<p id="s" role="status">${e(t.appWaiting)}</p>
<div class="row"><a class="btn small" id="again" href="/login/app" hidden>${e(t.newCode)}</a><a class="btn small ghost" href="/login">${e(t.back)}</a></div>
</section>`,
    { nonce: o.nonce, code: script },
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
.profile{display:grid;gap:22px}
.profile .who{gap:20px}
.profile .who b{font-size:30px;letter-spacing:-.02em}
.worlds{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:14px}
.world{display:grid;overflow:hidden;border:1px solid var(--line);border-radius:20px;background:var(--glass)}
.world .cover{aspect-ratio:1200/630;background:#222 center/cover no-repeat}
.world .cover.none{background:radial-gradient(circle at 30% 20%,rgba(108,192,74,.18),transparent 60%),#202020 url(/icon.png) center/44px no-repeat}
.world div{display:grid;gap:6px;padding:14px 16px 16px}
.world b{font-size:17px}
.world small{color:var(--text-3);font-size:13px}
.world .status{margin:0;font-size:13px}
.world .btn{justify-self:start;margin-top:6px}
`;

export interface ProfileView extends Base {
  account: Account;
  /** Gizli profili sahibi görüyor. */
  own: boolean;
  worlds: { code: string; preview: InvitePreview }[];
  /** Bakanla ilişki; girişsizse null. */
  relation: Relation | null;
}

export type Relation = "self" | "friends" | "sent" | "received" | "none";

/** Profildeki arkadaşlık düğmesi (ilişkiye göre). */
export function friendAction(t: AccountText, a: Pick<Account, "id" | "handle">, relation: Relation | null): string {
  switch (relation) {
    case null:
      return `<a class="btn small primary" href="/@${e(a.handle)}/add">${e(t.addFriend)}</a>`;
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

/** Herkese açık profil (`/@ad`). Gizliyse yalnız sahibi görür; başkasına `privateProfilePage`. */
export function profilePage(v: ProfileView): string {
  const t = ACCOUNT_TEXT[v.lang];
  const a = v.account;
  const when = new Intl.DateTimeFormat(v.lang, { month: "long", year: "numeric" }).format(new Date(a.createdAt * 1000));
  const banner =
    v.own && !a.profilePublic
      ? `<p class="note">${e(t.profileOwnPrivate)}</p><form method="post" action="${action("profile.public")}"><button class="btn small primary" type="submit">${e(t.makePublic)}</button></form>`
      : "";
  const worlds = v.worlds.length
    ? `<div class="worlds">${v.worlds
        .map(({ code, preview: w }) => {
          const line = statusLine(v.lang, w.status, w.shared);
          const cover = w.cover ? ` style="background-image:url('${e(w.cover)}')"` : "";
          return `<article class="world"><span class="cover${w.cover ? "" : " none"}"${cover}></span><div><b>${e(w.world)}</b><small>${e(w.tech)}</small>${
            line ? `<p class="status ${line.state}"><span class="dot"></span>${e(line.text)}</p>` : ""
          }<a class="btn small primary" href="/join/${e(code)}">${e(t.joinWorld)}</a></div></article>`;
        })
        .join("")}</div>`
    : `<p>${e(t.noWorlds)}</p>`;
  const topHtml = v.me ? `<a class="user" href="/account">${head(avatarUrl(v.me), 28)} @${e(v.me.handle)}</a>` : "";
  return layout(
    v.lang,
    {
      title: `${a.displayName} (@${a.handle}) · Cubby`,
      desc: t.profileDesc(a.displayName),
      url: `${v.origin}/@${a.handle}`,
      image: `${v.origin}/icon.png`,
      noindex: !a.profilePublic,
    },
    { style: STYLE + PROFILE_STYLE, topHtml },
    `<main class="page narrow" style="grid-template-columns:minmax(0,760px)">
<div class="profile">
${banner}
<section class="card">
<div class="who">${head(avatarUrl(a), 88)}<div><b>${e(a.displayName)}</b><span>@${e(a.handle)} · ${e(t.joined(when))}</span></div></div>
${v.own ? "" : `<div class="row">${friendAction(t, a, v.relation)}</div>`}
</section>
<section class="card">
<h2>${e(t.worldsTitle)}</h2>
${worlds}
</section>
</div>
</main>${footer(v.lang)}`,
  );
}
