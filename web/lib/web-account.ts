/**
 * Webdeki hesap: sayfalar (GET) ve formlar (POST `?op=…`). Kararlar `web-auth.ts`'te, veritabanı
 * `logins.ts`/`accounts.ts`'te; burada çerezler, Origin denetimi, hız sınırları ve yönlendirmeler var.
 *
 * Adresler (vercel.json): `/login`, `/login/again`, `/login/app`, `/signup`, `/account`, `/link/KOD`,
 * `/auth/<sağlayıcı>[/add]`, `/auth/callback`, `/discord[/start]`, `/errors[/<id>]` (yalnız kurucu). Rewrite hedefinde sorgu varsa gelen sorgu düşer; bu
 * yüzden sayfalar sorgu değil yol ve çerezle çalışır (dönüşte gelen `code`/`state` için `/auth/callback`
 * sorgusuz rewrite edilir).
 */

import { checkHandle, type Kv } from "./account-api.js";
import {
  accountPage,
  appLoginPage,
  codePage,
  linkPage,
  loginPage,
  friendAddPage,
  messageCard,
  privateProfilePage,
  profilePage,
  signupPage,
  type LoginOptions,
} from "./account-pages.js";
import { ACCOUNT_TEXT } from "./account-text.js";
import { accountById, deleteAccount, listDevices, removeDevice, updateProfile, type Account } from "./accounts.js";
import { BIRD_BADGE, BIRD_PATH } from "./bird.js";
import { birdPage } from "./bird-page.js";
import { normalizeCode } from "./code.js";
import { reconcile } from "./credits.js";
import { restorableByLogin, restoreAccount } from "./trash.js";
import { db, type Db } from "./db.js";
import { linkedDiscord, pushRole, shareDiscord, unshareDiscord } from "./discord-account.js";
import { discordPage } from "./discord-page.js";
import { checkEmailCode, issueEmailCode, normalizeEmail } from "./email-code.js";
import { errorPage, errorsPage } from "./errors-page.js";
import { groupDetail, isFounder, listGroups, parseFilter, setResolved, versionsSeen } from "./errors.js";
import { avatarUrl } from "./avatar.js";
import { notFoundPage } from "./html.js";
import { cleanDisplay, normalizeHandle, parseAvatar } from "./handle.js";
import { html, json, newNonce, originOf } from "./http.js";
import { langOf, type Lang } from "./i18n.js";
import {
  addLogin,
  createSession,
  deleteSession,
  loginsOf,
  passwordFor,
  pruneSessions,
  refreshSession,
  removeLogin,
  sessionByToken,
  setPassword,
  SESSION_DAYS,
  type Session,
} from "./logins.js";
import { codeMail, emailLoginAvailable, mailConfigured, sendMail } from "./mail.js";
import { emblemState, takeBird } from "./emblems-api.js";
import { finishOAuth, isProvider, PROVIDERS, providerEnabled, startOAuth, takeState, type Intent, type OAuthState } from "./oauth.js";
import { burnPasswordTime, hashPassword, passwordProblem, verifyPassword } from "./password.js";
import { forgetProfile, loadProfile } from "./profile-cache.js";
import {
  acceptRequest,
  cancelRequest,
  declineRequest,
  friendsOf,
  profileFriends,
  relation,
  removeFriend,
  requestFriend,
} from "./friends.js";
import {
  EMAIL_IP_RULES,
  EMAIL_RULES,
  FRIEND_RULES,
  PASSWORD_RULES,
  PROFILE_RULES,
  STATUS_RULES,
  WEB_RULES,
  allowed,
  allowedKey,
  redis,
} from "./store.js";
import {
  completeSignup,
  confirmLink,
  linkView,
  pendingSignup,
  pollAppLogin,
  resolveProof,
  safeNext,
  startAppLogin,
  agentOf,
  loginFrom,
  type Proof,
} from "./web-auth.js";

// --- Çerezler ---

const SID = "sid";
const NEXT = "next";
const SIGNUP = "su";
const OSTATE = "ost";
const APPLOGIN = "alc";
const FLASH = "flash";

function cookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get("cookie") ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

const setCookie = (name: string, value: string, maxAge: number) =>
  `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
const clearCookie = (name: string) => `${name}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

function redirect(location: string, set: string[] = []): Response {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const c of set) headers.append("set-cookie", c);
  return new Response(null, { status: 303, headers });
}

function withCookies(res: Response, set: string[]): Response {
  for (const c of set) res.headers.append("set-cookie", c);
  return res;
}

// --- Bağlam ---

interface Ctx {
  req: Request;
  d: Db;
  kv: Kv;
  lang: Lang;
  origin: string;
  jar: Record<string, string>;
  session: Session | null;
  me: Account | null;
  now: number;
}

async function context(req: Request): Promise<Ctx> {
  const d = db();
  const jar = cookies(req);
  const session = jar[SID] ? await sessionByToken(d, jar[SID]) : null;
  const me = session ? await accountById(d, session.accountId) : null;
  return {
    req,
    d,
    kv: redis(),
    lang: langOf(req).lang,
    origin: originOf(req),
    jar,
    session: me ? session : null,
    me,
    now: Math.floor(Date.now() / 1000),
  };
}

const providers = () => PROVIDERS.filter(providerEnabled);

const loginOptions = (c: Ctx, extra: Partial<LoginOptions> = {}): LoginOptions => ({
  lang: c.lang,
  origin: c.origin,
  me: c.me,
  providers: providers(),
  emailOn: emailLoginAvailable(),
  ...extra,
});

/** Oturumu açar (aynı hesapsa yeniler) ve dönüş adresine gider. */
async function signIn(c: Ctx, accountId: string): Promise<Response> {
  const set: string[] = [clearCookie(NEXT), clearCookie(SIGNUP)];
  if (c.session && c.session.accountId === accountId) {
    await refreshSession(c.d, c.session.id);
  } else {
    if (c.session) await deleteSession(c.d, c.session.id);
    const token = await createSession(c.d, accountId, agentOf(c.req));
    set.push(setCookie(SID, token, SESSION_DAYS * 86400));
    if (Math.random() < 0.05) await pruneSessions(c.d);
  }
  return redirect(safeNext(c.jar[NEXT]) ?? "/account", set);
}

/** Kimlik kanıtlandı (e-posta kodu, Discord, Google). */
async function proven(c: Ctx, proof: Proof, intent: Intent): Promise<Response> {
  const next = safeNext(c.jar[NEXT]);
  const r = await resolveProof({ db: c.d, kv: c.kv }, proof, { intent, next, session: c.session });
  if (r.kind === "session") return signIn(c, r.accountId);
  if (r.kind === "signup") return redirect("/signup", [setCookie(SIGNUP, r.token, 30 * 60)]);
  if (intent === "add" && c.session) return redirect("/account", [setCookie(FLASH, `error:${r.code}`, 60)]);
  return html(loginPage(loginOptions(c, { error: r.code })), 409);
}

/** Hassas işlem: son girişin üstünden çok geçtiyse tekrar giriş. */
const needsFresh = (c: Ctx) => (c.session && !c.session.fresh ? redirect("/login/again", [setCookie(NEXT, "/account", 900)]) : null);

const flashTo = (code: string) => redirect("/account", [setCookie(FLASH, code, 60)]);

async function readForm(req: Request): Promise<URLSearchParams | null> {
  const text = await req.text().catch(() => "");
  if (text.length > 8192) return null;
  return new URLSearchParams(text);
}

/**
 * CSRF: istek kendi sayfamızdan mı. Sayfalar `no-referrer` olduğu için tarayıcı form POST'unda
 * `Origin: null` gönderir; o zaman tarayıcının sahtelenemeyen `Sec-Fetch-Site`'ına bakılır.
 */
function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (origin && origin !== "null") return origin === originOf(req);
  return req.headers.get("sec-fetch-site") === "same-origin";
}

/** Kayıt formu için ad önerisi: "Fırat Tuna" → "firattuna". */
function suggestHandle(s: string): string {
  const map: Record<string, string> = { ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u" };
  const h = s
    .split("@")[0]
    .replace(/[çğıİöşü]/gi, (ch) => map[ch.toLowerCase()] ?? map[ch] ?? ch)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 20);
  return normalizeHandle(h) ?? "";
}

// --- Hata raporları (yalnız kurucu) ---

const headerOf = (me: Account | null) => (me ? { handle: me.handle, avatar: avatarUrl(me) } : null);
/** Kurucu olmayana sayfanın varlığı söylenmez: bilinmeyen adresle aynı yanıt. */
const missing = (c: Ctx) => html(notFoundPage(c.lang, c.origin, headerOf(c.me)), 404);

async function errorsGet(c: Ctx, q: URLSearchParams): Promise<Response> {
  if (!c.me || !(await isFounder(c.d, c.me.id))) return missing(c);
  const base = { lang: c.lang, origin: c.origin, user: headerOf(c.me), now: c.now };
  const id = q.get("id");
  if (id !== null) {
    const g = /^\d{1,15}$/.test(id) ? await groupDetail(c.d, Number(id)) : null;
    return g ? html(errorPage(base, g.group, g.reports)) : missing(c);
  }
  const f = parseFilter(q);
  const [groups, seen] = await Promise.all([listGroups(c.d, f), versionsSeen(c.d)]);
  return html(errorsPage(base, f, groups, seen));
}

async function errorsPost(c: Ctx, f: URLSearchParams): Promise<Response> {
  if (!c.me || !(await isFounder(c.d, c.me.id))) return missing(c);
  const id = f.get("id") ?? "";
  if (!/^\d{1,15}$/.test(id)) return missing(c);
  await setResolved(c.d, Number(id), f.get("do") === "resolve");
  return redirect("/errors");
}

// --- GET ---

export async function webGet(req: Request, op: string | null): Promise<Response> {
  const c = await context(req);
  const t = ACCOUNT_TEXT[c.lang];
  const url = new URL(req.url);

  // Discord/Google dönüşü: rewrite sorgusuz, `code` ve `state` gelir.
  if (!op && url.searchParams.has("state")) return oauthCallback(c, url);

  switch (op) {
    case "errors":
      return errorsGet(c, url.searchParams);

    case "login":
      if (c.me) return redirect(safeNext(c.jar[NEXT]) ?? "/account", c.jar[NEXT] ? [clearCookie(NEXT)] : []);
      return html(loginPage(loginOptions(c)));

    case "again":
      if (!c.me) return redirect("/login");
      return html(loginPage(loginOptions(c, { again: true })));

    case "applogin": {
      const { code, secret } = await startAppLogin(c.kv, loginFrom(c.req, c.now));
      const nonce = newNonce();
      return withCookies(html(appLoginPage({ lang: c.lang, origin: c.origin, me: c.me, code, nonce }), 200, nonce), [
        setCookie(APPLOGIN, secret, 600),
      ]);
    }

    case "signup": {
      const p = c.jar[SIGNUP] ? await pendingSignup(c.kv, c.jar[SIGNUP]) : null;
      if (!p) return redirect("/login");
      const who = p.proof.kind === "email" ? p.proof.subject : `${t.kind[p.proof.kind]} (${p.proof.label})`;
      const name = p.proof.label ?? p.proof.subject.split("@")[0];
      return html(
        signupPage({
          lang: c.lang,
          origin: c.origin,
          who,
          name: cleanDisplay(name) ?? "",
          handle: suggestHandle(name),
          avatar: "preset:0",
          withPassword: p.proof.kind === "email",
          restorable: await restorableByLogin(c.d, p.proof.kind, p.proof.subject),
        }),
      );
    }

    case "account": {
      if (!c.me || !c.session) return redirect("/login", [setCookie(NEXT, "/account", 900)]);
      const flash = c.jar[FLASH] ?? "";
      const [devices, logins, friends] = await Promise.all([
        listDevices(c.d, c.me.id),
        loginsOf(c.d, c.me.id),
        friendsOf(c.d, c.kv, c.me.id, c.now),
      ]);
      const res = html(
        accountPage({
          friends,
          lang: c.lang,
          origin: c.origin,
          me: c.me,
          devices,
          logins,
          providers: providers(),
          emailOn: emailLoginAvailable(),
          now: c.now,
          notice: flash === "saved" ? t.saved : null,
          error: flash.startsWith("error:") ? flash.slice(6) : null,
        }),
      );
      return flash ? withCookies(res, [clearCookie(FLASH)]) : res;
    }

    case "user": {
      const h = normalizeHandle(url.searchParams.get("h"));
      if (!h) return html(messageCard(c, t.profileMissingTitle, t.profileMissingText), 404);
      const own = c.me?.handle === h;
      const p = await loadProfile({ db: c.d, kv: c.kv, allow: () => allowed(c.req, "profile", PROFILE_RULES) }, h, own);
      if (p === "limited") {
        const res = html(messageCard(c, t.slowDownTitle, t.errors.rate_limited), 429);
        res.headers.set("retry-after", "60");
        return res;
      }
      if (p.kind === "missing") return html(messageCard(c, t.profileMissingTitle, t.profileMissingText), 404);
      // Ad değişmiş: eski bağlantı yeni ada gider.
      if (p.kind === "moved") return new Response(null, { status: 301, headers: { location: `/u/${p.to}` } });
      const a = p.account;
      const rel = c.me ? await relation(c.d, c.me.id, a.id) : null;
      // Arkadaş bağlantısı: girişsizse önce giriş, sonra buraya dönülür.
      if (url.searchParams.get("add") === "1") {
        if (!c.me || !rel) return redirect("/login", [setCookie(NEXT, `/u/${a.handle}/add`, 900)]);
        return html(friendAddPage({ lang: c.lang, origin: c.origin, me: c.me, account: a, relation: rel }));
      }
      // Gizli profil (sahibi değil): ad ve yüz, arkadaşlık isteği gönderilebilir.
      if (p.kind === "private") {
        return html(privateProfilePage({ lang: c.lang, origin: c.origin, me: c.me, account: a, relation: rel, emblems: p.emblems }));
      }
      // Ortak arkadaşlar bakana özel: önbellekte değil, her istekte.
      const fr = c.me && !own ? await profileFriends(c.d, a.id, c.me.id) : { mutual: [], mutualCount: 0 };
      return html(
        profilePage({
          lang: c.lang,
          origin: c.origin,
          me: c.me,
          account: a,
          own,
          worlds: p.worlds,
          relation: rel,
          friendCount: p.friendCount,
          mutual: fr.mutual,
          mutualCount: fr.mutualCount,
          emblems: p.emblems,
        }),
      );
    }

    case "link": {
      const code = normalizeCode(url.searchParams.get("c"));
      if (!code) return html(messageCard(c, t.linkTitle, t.linkExpired), 404);
      const view = await linkView({ db: c.d, kv: c.kv }, code, c.session);
      const res = html(linkPage({ lang: c.lang, origin: c.origin, me: c.me, code, view, login: loginOptions(c) }), view.state === "expired" ? 404 : 200);
      // Girişten sonra buraya dönülsün.
      return view.state === "login" ? withCookies(res, [setCookie(NEXT, `/link/${code}`, 900)]) : res;
    }

    case "discord": {
      const flash = c.jar[FLASH] ?? "";
      const res = html(
        discordPage({
          lang: c.lang,
          origin: c.origin,
          me: c.me,
          linked: c.me ? await linkedDiscord(c.d, c.me.id) : null,
          enabled: providerEnabled("discord-bot"),
          flash,
        }),
      );
      return flash ? withCookies(res, [clearCookie(FLASH)]) : res;
    }

    // Örneklerdeki kod (`/join/K7M-2QX`): kuşun mektubu.
    case "bird": {
      const has = !!c.me && (await emblemState(c.d, c.me.id)).specials.includes(BIRD_BADGE);
      const fresh = has && c.jar[FLASH] === "bird";
      const res = html(birdPage({ lang: c.lang, origin: c.origin, me: c.me, has, fresh }));
      return fresh ? withCookies(res, [clearCookie(FLASH)]) : res;
    }

    case "discordstart": {
      if (!providerEnabled("discord-bot")) return redirect("/discord");
      // Başka siteden açılan bağlantı bağlamayı başlatamaz: önce ne görüneceğini söyleyen sayfa.
      if ((req.headers.get("sec-fetch-site") ?? "same-origin") !== "same-origin") return redirect("/discord");
      if (!c.me) return redirect("/login", [setCookie(NEXT, "/discord", 1800)]);
      const { url: to, state } = await startOAuth(c.kv, "discord-bot", c.origin, "add", "/discord", c.me.id);
      return redirect(to, [setCookie(OSTATE, state, 600)]);
    }

    case "oauth": {
      const p = url.searchParams.get("p");
      if (!isProvider(p) || !providerEnabled(p)) return redirect("/login");
      const intent: Intent = url.searchParams.get("i") === "add" ? "add" : "login";
      if (intent === "add" && !c.me) return redirect("/login");
      const { url: to, state } = await startOAuth(c.kv, p, c.origin, intent, safeNext(c.jar[NEXT]));
      return redirect(to, [setCookie(OSTATE, state, 600)]);
    }
  }
  return html(messageCard(c, t.linkTitle, t.errors.bad_request), 404);
}

async function oauthCallback(c: Ctx, url: URL): Promise<Response> {
  const state = url.searchParams.get("state") ?? "";
  const code = url.searchParams.get("code");
  // State tarayıcıya çerezle bağlı: başkasının başlattığı giriş bu tarayıcıda tamamlanamaz.
  const s = state && c.jar[OSTATE] === state ? await takeState(c.kv, state) : null;
  const clear = [clearCookie(OSTATE)];
  if (s?.provider === "discord-bot") return withCookies(await linkDiscord(c, s, code), clear);
  if (!s || !code) return withCookies(html(loginPage(loginOptions(c, { error: "oauth_failed" })), 400), clear);
  const id = await finishOAuth(s, code, c.origin).catch(() => null);
  if (!id) return withCookies(html(loginPage(loginOptions(c, { error: "oauth_failed" })), 502), clear);
  return withCookies(await proven(c, { kind: s.provider, subject: id.subject, label: id.label }, s.intent), clear);
}

/** Discord sunucusuna bağlama dönüşü: bağlamayı başlatan hesap hâlâ açık olmalı. */
async function linkDiscord(c: Ctx, s: OAuthState, code: string | null): Promise<Response> {
  const back = (flash: string) => redirect("/discord", [setCookie(FLASH, flash, 60)]);
  if (!code) return back("denied");
  if (!c.me || c.me.id !== s.account) return back("oauth_failed");
  const id = await finishOAuth(s, code, c.origin).catch(() => null);
  if (!id) return back("oauth_failed");
  if ((await addLogin(c.d, c.me.id, "discord", id.subject, id.label)) !== "ok") return back("taken");
  await shareDiscord(c.d, c.me.id, id.subject);
  return back(id.accessToken && (await pushRole(id.accessToken, c.me.handle)) ? "linked" : "norole");
}

// --- POST ---

export async function webPost(req: Request, op: string): Promise<Response> {
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const c = await context(req);
  const t = ACCOUNT_TEXT[c.lang];
  // Uygulamayla giriş bekleyen sayfa 2,5 sn'de bir sorar: kendi kovası olsun, formların sınırını tüketmesin.
  const poll = op === "applogin.poll";
  if (!(await allowed(req, poll ? "web-poll" : "web", poll ? STATUS_RULES : WEB_RULES))) {
    return poll ? json({ status: "pending" }) : html(loginPage(loginOptions(c, { error: "rate_limited" })), 429);
  }
  const f = await readForm(req);
  if (!f) return html(loginPage(loginOptions(c, { error: "bad_request" })), 400);
  const intent: Intent = f.get("intent") === "add" && c.me ? "add" : "login";
  const fail = (error: string, status = 400) =>
    intent === "add" ? flashTo(`error:${error}`) : html(loginPage(loginOptions(c, { error, email: f.get("email") ?? "" })), status);

  switch (op) {
    case "errors":
      return errorsPost(c, f);

    case "email.send": {
      if (!emailLoginAvailable()) return fail("bad_request");
      const email = normalizeEmail(f.get("email"));
      if (!email) return fail("bad_email");
      if (!(await allowed(req, "email-ip", EMAIL_IP_RULES)) || !(await allowedKey("email", email, EMAIL_RULES))) {
        return fail("rate_limited", 429);
      }
      const code = await issueEmailCode(c.kv, email, c.now);
      try {
        await sendMail(codeMail(c.lang, email, code));
      } catch (e) {
        console.error("mail", e);
        return fail("mail_failed", 502);
      }
      // Yalnız yerel geliştirmede ve SMTP yokken kod sayfada görünür; preview ve production'da asla.
      const local = !process.env.VERCEL_ENV || process.env.VERCEL_ENV === "development";
      const devCode = local && !mailConfigured() ? code : null;
      return html(codePage({ lang: c.lang, origin: c.origin, me: c.me, email, intent, devCode }));
    }

    case "email.verify": {
      const email = normalizeEmail(f.get("email"));
      if (!email) return fail("bad_email");
      const r = await checkEmailCode(c.kv, email, f.get("code") ?? "", c.now);
      if (r !== "ok") return html(codePage({ lang: c.lang, origin: c.origin, me: c.me, email, intent, error: r }), 400);
      return proven(c, { kind: "email", subject: email, label: null }, intent);
    }

    case "password.login": {
      const email = normalizeEmail(f.get("email"));
      const password = f.get("password") ?? "";
      if (!email || !password) return fail("bad_password");
      if (!(await allowedKey("password", email, PASSWORD_RULES))) return fail("rate_limited", 429);
      const p = await passwordFor(c.d, email);
      if (!p) {
        await burnPasswordTime(password);
        return fail("bad_password", 401);
      }
      if (!(await verifyPassword(password, p.hash))) return fail("bad_password", 401);
      return signIn(c, p.accountId);
    }

    // Kayıt formundaki "Hesabımı geri getir": bu girişle silinmiş hesap (30 gün içinde) geri gelir.
    case "signup.restore": {
      const pending = await pendingSignup(c.kv, c.jar[SIGNUP] ?? "");
      if (!pending) return redirect("/login", [clearCookie(SIGNUP)]);
      const r = await restorableByLogin(c.d, pending.proof.kind, pending.proof.subject);
      const back = r ? await restoreAccount(c.d, r.trashId) : null;
      if (!back) return redirect("/signup");
      return withCookies(await signIn(c, back.accountId), [clearCookie(SIGNUP)]);
    }

    case "signup": {
      const token = c.jar[SIGNUP] ?? "";
      const name = cleanDisplay(f.get("name"));
      const avatar = parseAvatar(f.get("avatar")) ?? "preset:0";
      const pending = await pendingSignup(c.kv, token);
      if (!pending) return redirect("/login", [clearCookie(SIGNUP)]);
      const withPassword = pending.proof.kind === "email";
      const password = withPassword ? (f.get("password") ?? "") : "";
      const again = (error: string, status = 400) =>
        html(
          signupPage({
            lang: c.lang,
            origin: c.origin,
            who: pending.proof.kind === "email" ? pending.proof.subject : `${t.kind[pending.proof.kind]} (${pending.proof.label})`,
            name: f.get("name") ?? "",
            handle: f.get("handle") ?? "",
            avatar,
            withPassword,
            error,
          }),
          status,
        );
      if (!name) return again("bad_name");
      const problem = password ? passwordProblem(password) : null;
      if (problem) return again(problem);
      const h = await checkHandle(c.d, f.get("handle"), null);
      if (typeof h !== "string") return again(h.error, h.error === "handle_taken" ? 409 : 400);
      const r = await completeSignup({ db: c.d, kv: c.kv }, token, { handle: h, displayName: name, avatar: avatar === "skin" ? "preset:0" : avatar });
      if (r === "expired") return redirect("/login", [clearCookie(SIGNUP)]);
      if (typeof r === "string") return again(r, 409);
      if (password) await setPassword(c.d, r.account.id, await hashPassword(password));
      return signIn(c, r.account.id);
    }

    case "applogin.poll": {
      const r = await pollAppLogin({ db: c.d, kv: c.kv }, f.get("code") ?? "", c.jar[APPLOGIN] ?? "");
      if (r.status !== "done") return json({ status: r.status });
      if (c.session) await deleteSession(c.d, c.session.id);
      const token = await createSession(c.d, r.account.id, agentOf(req));
      return withCookies(json({ status: "done" }), [setCookie(SID, token, SESSION_DAYS * 86400), clearCookie(APPLOGIN)]);
    }
  }

  if (op === "bird.take") {
    if (!c.me) return redirect("/login", [setCookie(NEXT, BIRD_PATH, 1800)]);
    const fresh = await takeBird(c.d, c.me.id);
    await reconcile(c.d, c.me.id, await emblemState(c.d, c.me.id), Date.now());
    if (!fresh) return redirect(BIRD_PATH);
    await forgetProfile(c.kv, c.me.handle);
    return redirect(BIRD_PATH, [setCookie(FLASH, "bird", 60)]);
  }

  // Bundan sonrası oturum ister.
  if (!c.me || !c.session) return redirect("/login", [setCookie(NEXT, "/account", 900)]);

  switch (op) {
    case "signout":
      await deleteSession(c.d, c.session.id);
      return redirect("/", [clearCookie(SID)]);

    case "friend.request": {
      const h = normalizeHandle(f.get("handle"));
      if (!h) return flashTo("error:bad_request");
      if (!(await allowedKey("friendreq", c.me.id, FRIEND_RULES))) return flashTo("error:rate_limited");
      const r = await requestFriend(c.d, c.me.id, h);
      if (r === "too_many") return flashTo("error:too_many_friends");
      return redirect(r === "not_found" ? "/account" : `/u/${h}`);
    }

    case "friend.accept": {
      const r = await acceptRequest(c.d, c.me.id, f.get("account"));
      if (r === "too_many") return flashTo("error:too_many_friends");
      const back = normalizeHandle(f.get("back"));
      return redirect(back ? `/u/${back}` : "/account#friends");
    }

    case "friend.decline":
      await declineRequest(c.d, c.me.id, f.get("account"));
      return redirect("/account#friends");

    case "friend.cancel":
      await cancelRequest(c.d, c.me.id, f.get("account"));
      return redirect("/account#friends");

    case "friend.remove":
      await removeFriend(c.d, c.kv, c.me.id, f.get("account"));
      return redirect("/account#friends");

    case "profile.public": {
      await updateProfile(c.d, c.me.id, { profilePublic: true });
      await forgetProfile(c.kv, c.me.handle);
      return redirect(`/u/${c.me.handle}`);
    }

    case "profile": {
      const name = cleanDisplay(f.get("name"));
      if (!name) return flashTo("error:bad_name");
      const h = await checkHandle(c.d, f.get("handle"), c.me.id);
      if (typeof h !== "string") return flashTo(`error:${h.error}`);
      const avatar = parseAvatar(f.get("avatar")) ?? c.me.avatar;
      const r = await updateProfile(c.d, c.me.id, {
        displayName: name,
        handle: h === c.me.handle ? undefined : h,
        avatar,
        profilePublic: f.get("public") === "1",
      });
      if (typeof r === "string") return flashTo(`error:${r === "no_skin" ? "bad_request" : r}`);
      await forgetProfile(c.kv, c.me.handle, h);
      return flashTo("saved");
    }

    case "password.set": {
      const password = f.get("password") ?? "";
      const problem = passwordProblem(password);
      if (problem) return flashTo(`error:${problem}`);
      const r = await setPassword(c.d, c.me.id, await hashPassword(password));
      return flashTo(r === "ok" ? "saved" : "error:no_email");
    }

    case "discord.off":
      await unshareDiscord(c.d, c.me.id);
      return redirect("/discord", [setCookie(FLASH, "off", 60)]);

    case "login.remove": {
      const fresh = needsFresh(c);
      if (fresh) return fresh;
      const r = await removeLogin(c.d, c.me.id, Number(f.get("id")));
      return flashTo(r === "ok" ? "saved" : `error:${r === "not_found" ? "bad_request" : r}`);
    }

    case "device.remove": {
      const fresh = needsFresh(c);
      if (fresh) return fresh;
      const r = await removeDevice(c.d, c.me.id, f.get("key") ?? "");
      return flashTo(r === "ok" ? "saved" : `error:${r === "last_device" ? "last_method" : "bad_request"}`);
    }

    case "account.delete": {
      const fresh = needsFresh(c);
      if (fresh) return fresh;
      if ((f.get("confirm") ?? "").trim().replace(/^@/, "").toLowerCase() !== c.me.handle) return flashTo("error:confirm_handle");
      await deleteAccount(c.d, c.me.id, "web");
      return withCookies(html(messageCard({ lang: c.lang, origin: c.origin }, t.danger, t.deleted, { href: "/", label: "Cubby" })), [
        clearCookie(SID),
      ]);
    }

    case "link.confirm": {
      const code = normalizeCode(f.get("code"));
      if (!code) return html(messageCard(c, t.linkTitle, t.linkExpired), 404);
      const r = await confirmLink({ db: c.d, kv: c.kv }, code, c.session, f.get("keep") === "local" ? "local" : "web");
      if (r === "expired") return redirect(`/link/${code}`);
      if (typeof r === "string") {
        const view = await linkView({ db: c.d, kv: c.kv }, code, c.session);
        return html(linkPage({ lang: c.lang, origin: c.origin, me: c.me, code, view, error: r === "too_many" ? "too_many_devices" : "bad_request" }), 409);
      }
      if (r.accountId !== c.session.accountId) {
        // Cihazdaki profil kaldı: webdeki hesap (ve oturumu) ona katıldı.
        const token = await createSession(c.d, r.accountId, agentOf(req));
        return redirect(`/link/${code}`, [setCookie(SID, token, SESSION_DAYS * 86400)]);
      }
      return redirect(`/link/${code}`);
    }
  }
  return json({ error: "bad_request" }, 400);
}
