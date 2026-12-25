/**
 * Webdeki giriş akışının kararları (sayfalardan bağımsız, testlenebilir):
 *
 * - Kimlik kanıtlanınca (e-posta kodu, Discord, Google) ne olur: bilinen hesaba giriş, açık hesaba yöntem
 *   ekleme, cihazdaki hızlı profili hesaba çevirme ya da kayıt.
 * - `/link/KOD`: uygulamadan gelen bağlama isteğinin durumu ve onayı (gerekirse iki hesap birleşir).
 * - "Cubby uygulamasıyla gir": tarayıcıdaki kod uygulamada onaylanır.
 */

import {
  LINK_TTL,
  appLoginKey,
  linkKey,
  uniqueLabel,
  type AppLogin,
  type Kv,
  type LoginFrom,
  type LinkRecord,
} from "./account-api.js";
import { accountByDevice, accountById, addDevice, listDevices, type Account } from "./accounts.js";
import { newCode, normalizeCode } from "./code.js";
import type { Db } from "./db.js";
import {
  accountByLogin,
  addLogin,
  createWebAccount,
  mergeAccounts,
  type IdentityKind,
  type Session,
} from "./logins.js";
import type { Intent } from "./oauth.js";

export interface Deps {
  db: Db;
  kv: Kv;
}

export interface Proof {
  kind: IdentityKind;
  subject: string;
  /** Discord/Google'daki ad; e-postada null. */
  label: string | null;
}

export type Outcome =
  | { kind: "session"; accountId: string }
  | { kind: "signup"; token: string }
  | { kind: "error"; code: "login_taken" | "link_failed" };

/** Kayıt formunu bekleyen kanıt (30 dakika). */
export interface PendingSignup {
  proof: Proof;
  next: string | null;
}
const SIGNUP_TTL = 30 * 60;
const signupKey = (token: string) => `signup:${token}`;

/** Güvenli dönüş adresi: yalnız kendi sayfalarımız. */
export function safeNext(v: unknown): string | null {
  if (typeof v !== "string") return null;
  return /^\/(account|discord|join\/K7M-2QX|link\/[A-Z2-9]{6}|(?:@|u\/)[a-z0-9_.]{3,20}\/add)$/.test(v) ? v : null;
}

const linkCodeOf = (next: string | null) => (next?.startsWith("/link/") ? normalizeCode(next.slice(6)) : null);

const randomToken = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24))))
    .replace(/\+/g, "-")
    .replace(/\//g, "_");

/**
 * Kimlik kanıtlandı: sırayla
 * 1. yöntem bir hesaptaysa o hesaba giriş (açık başka hesaba eklemeye çalışılıyorsa hata);
 * 2. açık hesaba ekleme isteniyorsa eklenir;
 * 3. `/link/KOD`'dan gelindiyse ve o cihazda hızlı profil varsa yöntem o profile eklenir (hesaba çevirme);
 * 4. yoksa kayıt formu.
 */
export async function resolveProof(
  { db: d, kv }: Deps,
  proof: Proof,
  ctx: { intent: Intent; next: string | null; session: Session | null },
): Promise<Outcome> {
  const known = await accountByLogin(d, proof.kind, proof.subject);
  if (known) {
    if (ctx.intent === "add" && ctx.session && ctx.session.accountId !== known.id) return { kind: "error", code: "login_taken" };
    // Discord/Google adı değişmiş olabilir.
    if (proof.label) await addLogin(d, known.id, proof.kind, proof.subject, proof.label);
    return { kind: "session", accountId: known.id };
  }

  if (ctx.intent === "add" && ctx.session) {
    const r = await addLogin(d, ctx.session.accountId, proof.kind, proof.subject, proof.label);
    return r === "ok" ? { kind: "session", accountId: ctx.session.accountId } : { kind: "error", code: r };
  }

  const code = linkCodeOf(ctx.next);
  if (code && !ctx.session) {
    const rec = await kv.get<LinkRecord>(linkKey(code));
    const local = rec && !rec.done ? await accountByDevice(d, rec.device) : null;
    if (local) {
      const r = await addLogin(d, local.id, proof.kind, proof.subject, proof.label);
      if (r !== "ok") return { kind: "error", code: r };
      return { kind: "session", accountId: local.id };
    }
  }

  const token = randomToken();
  const pending: PendingSignup = { proof, next: ctx.next };
  await kv.set(signupKey(token), pending, { ex: SIGNUP_TTL });
  return { kind: "signup", token };
}

export async function pendingSignup(kv: Kv, token: string): Promise<PendingSignup | null> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(token)) return null;
  return kv.get<PendingSignup>(signupKey(token));
}

/** Kayıt formu gönderildi: hesap kanıtlanan yöntemle açılır. */
export async function completeSignup(
  { db: d, kv }: Deps,
  token: string,
  v: { handle: string; displayName: string; avatar: string },
): Promise<{ account: Account; next: string | null } | "expired" | "handle_taken" | "login_taken"> {
  const p = await pendingSignup(kv, token);
  if (!p) return "expired";
  const a = await createWebAccount(d, { ...v, ...p.proof });
  if (typeof a === "string") return a;
  await kv.del(signupKey(token));
  return { account: a, next: p.next };
}

// --- /link/KOD ---

export type LinkView =
  | { state: "expired" }
  | { state: "done" }
  /** Giriş gerekli; cihazda profil varsa adı (giriş yöntemi o profile eklenir). */
  | { state: "login"; local: Account | null; label: string }
  /** Hesapsız cihaz, açık hesaba bağlanacak. */
  | { state: "confirm"; label: string }
  /** Cihazda başka bir profil var: hangisi kalsın. */
  | { state: "choose"; local: Account; label: string };

async function linkRecord(kv: Kv, code: string): Promise<LinkRecord | null> {
  return kv.get<LinkRecord>(linkKey(code));
}

async function markDone(kv: Kv, code: string, rec: LinkRecord, accountId: string) {
  await kv.set(linkKey(code), { ...rec, done: accountId }, { ex: LINK_TTL });
}

export async function linkView({ db: d, kv }: Deps, code: string, session: Session | null): Promise<LinkView> {
  const rec = await linkRecord(kv, code);
  if (!rec) return { state: "expired" };
  if (rec.done) return { state: "done" };
  const local = await accountByDevice(d, rec.device);
  if (!session) return { state: "login", local, label: rec.label };
  if (!local) return { state: "confirm", label: rec.label };
  if (local.id === session.accountId) {
    // Bu cihaz zaten bu hesapta (ör. hızlı profil az önce hesaba çevrildi).
    await markDone(kv, code, rec, local.id);
    return { state: "done" };
  }
  return { state: "choose", local, label: rec.label };
}

/**
 * Bağlamayı onaylar. Hesapsız cihaz açık hesaba eklenir; cihazda başka profil varsa `keep` kalır, diğeri
 * ona katılır. Dönen hesap tarayıcıda açık kalacak hesaptır (değiştiyse yeni oturum gerekir).
 */
export async function confirmLink(
  { db: d, kv }: Deps,
  code: string,
  session: Session,
  keep: "local" | "web" = "web",
): Promise<{ accountId: string } | "expired" | "too_many" | "device_has_account"> {
  const rec = await linkRecord(kv, code);
  if (!rec || rec.done) return "expired";
  const local = await accountByDevice(d, rec.device);
  if (!local) {
    const label = uniqueLabel(rec.label, (await listDevices(d, session.accountId)).map((x) => x.label));
    const r = await addDevice(d, session.accountId, rec.device, label);
    if (r !== "ok") return r;
    await markDone(kv, code, rec, session.accountId);
    return { accountId: session.accountId };
  }
  if (local.id !== session.accountId) {
    const [k, drop] = keep === "local" ? [local.id, session.accountId] : [session.accountId, local.id];
    await mergeAccounts(d, k, drop);
    await markDone(kv, code, rec, k);
    return { accountId: k };
  }
  await markDone(kv, code, rec, local.id);
  return { accountId: local.id };
}

// --- Cubby uygulamasıyla gir ---

async function sha256Hex(s: string): Promise<string> {
  const x = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(x)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Tarayıcıya gösterilecek kod ve çereze konacak gizli değer. */
/** "Chrome · Windows" gibi kısa ad. */
export function agentOf(req: Request): string {
  const ua = req.headers.get("user-agent") ?? "";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return [browser, os].filter(Boolean).join(" · ");
}

/** Başlık değeri: URL kodluysa çözülür, kısaltılır; boşsa yok. */
function geo(req: Request, name: string): string | undefined {
  const raw = req.headers.get(name);
  if (!raw) return undefined;
  let v = raw;
  try {
    v = decodeURIComponent(raw);
  } catch {
    // Bozuk kodlama: olduğu gibi.
  }
  v = v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 64);
  return v || undefined;
}

/**
 * İsteğin yaklaşık yeri ve tarayıcısı. Yer, Vercel'in IP'den çıkardığı başlıklardan gelir (yerelde
 * yoktur); IP adresinin kendisi alınmaz.
 */
export function loginFrom(req: Request, now: number): LoginFrom {
  return {
    city: geo(req, "x-vercel-ip-city"),
    region: geo(req, "x-vercel-ip-country-region"),
    country: geo(req, "x-vercel-ip-country"),
    agent: agentOf(req),
    at: now,
  };
}

export async function startAppLogin(kv: Kv, from?: LoginFrom): Promise<{ code: string; secret: string }> {
  const code = newCode();
  const secret = randomToken();
  const v: AppLogin = { secret: await sha256Hex(secret), account: null, ...(from ? { from } : {}) };
  await kv.set(appLoginKey(code), v, { ex: LINK_TTL });
  return { code, secret };
}

export async function pollAppLogin(
  { db: d, kv }: Deps,
  code: string,
  secret: string,
): Promise<{ status: "pending" | "expired" } | { status: "done"; account: Account }> {
  const c = normalizeCode(code);
  const v = c ? await kv.get<AppLogin>(appLoginKey(c)) : null;
  if (!c || !v || v.secret !== (await sha256Hex(secret))) return { status: "expired" };
  if (!v.account) return { status: "pending" };
  await kv.del(appLoginKey(c));
  const a = await accountById(d, v.account);
  return a ? { status: "done", account: a } : { status: "expired" };
}
