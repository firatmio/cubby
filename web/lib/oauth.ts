/**
 * Discord ve Google ile giriş (OAuth 2, `state` + PKCE). Anahtarlar Vercel'de: `DISCORD_CLIENT_ID`,
 * `DISCORD_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Anahtarı olmayan sağlayıcının
 * düğmesi görünmez. Dönüş adresi hepsinde `<origin>/auth/callback`.
 *
 * `discord-bot` giriş değil: Discord sunucusuna bağlama (`/discord`), botun kendi uygulamasıyla
 * (`DISCORD_BOT_CLIENT_SECRET`). Rol izni PKCE ile istenemiyor; orada `state` + çerez + gizli anahtar var.
 */

import type { Kv } from "./account-api.js";
import { APP_ID } from "./discord-ui.js";

export type Provider = "discord" | "google";
export const PROVIDERS: Provider[] = ["discord", "google"];
export type Flow = Provider | "discord-bot";

/** Girişin amacı: giriş/kayıt, açık hesaba yöntem ekleme (`discord-bot` akışında: sunucuya bağlama). */
export type Intent = "login" | "add";

export interface OAuthState {
  provider: Flow;
  /** PKCE; `discord-bot` akışında boş. */
  verifier: string;
  intent: Intent;
  /** Girişten sonra dönülecek yer (`/link/KOD` ya da `/account`). */
  next: string | null;
  /** `discord-bot`: bağlamayı başlatan Cubby hesabı. */
  account?: string;
}

export interface Identity {
  subject: string;
  /** Hesap sayfasında görünen ad. */
  label: string;
  /** Yalnız `discord-bot` akışında; saklanmaz. */
  accessToken?: string;
}

const STATE_TTL = 10 * 60;
export const callbackPath = "/auth/callback";

interface Config {
  authorize: string;
  token: string;
  user: string;
  scope: string;
  id: string | undefined;
  secret: string | undefined;
  identity: (u: Record<string, unknown>) => Identity | null;
}

function config(p: Flow): Config {
  if (p !== "google") {
    const bot = p === "discord-bot";
    return {
      authorize: "https://discord.com/oauth2/authorize",
      token: "https://discord.com/api/oauth2/token",
      user: "https://discord.com/api/users/@me",
      scope: bot ? "identify role_connections.write" : "identify",
      id: bot ? APP_ID : process.env.DISCORD_CLIENT_ID,
      secret: bot ? process.env.DISCORD_BOT_CLIENT_SECRET : process.env.DISCORD_CLIENT_SECRET,
      identity: (u) =>
        typeof u.id === "string"
          ? { subject: u.id, label: String(u.global_name || u.username || u.id).slice(0, 64) }
          : null,
    };
  }
  return {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    user: "https://openidconnect.googleapis.com/v1/userinfo",
    scope: "openid email",
    id: process.env.GOOGLE_CLIENT_ID,
    secret: process.env.GOOGLE_CLIENT_SECRET,
    identity: (u) =>
      typeof u.sub === "string" ? { subject: u.sub, label: String(u.email || u.name || u.sub).slice(0, 64) } : null,
  };
}

export const providerEnabled = (p: Flow) => {
  const c = config(p);
  return !!(c.id && c.secret);
};

export const isProvider = (v: unknown): v is Provider => v === "discord" || v === "google";

const b64url = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const random = (n: number) => b64url(crypto.getRandomValues(new Uint8Array(n)));

async function challenge(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

const stateKey = (state: string) => `oauth:${state}`;

/** Sağlayıcının giriş sayfasının adresi ve tarayıcıya çerezle bağlanacak `state`. */
export async function startOAuth(
  kv: Kv,
  provider: Flow,
  origin: string,
  intent: Intent,
  next: string | null,
  account?: string,
): Promise<{ url: string; state: string }> {
  const c = config(provider);
  if (!c.id || !c.secret) throw new Error(`${provider} is not configured`);
  const state = random(24);
  const bot = provider === "discord-bot";
  const verifier = bot ? "" : random(48);
  const v: OAuthState = { provider, verifier, intent, next, ...(account ? { account } : {}) };
  await kv.set(stateKey(state), v, { ex: STATE_TTL });
  const q = new URLSearchParams({
    response_type: "code",
    client_id: c.id,
    redirect_uri: origin + callbackPath,
    scope: c.scope,
    state,
    ...(bot ? {} : { code_challenge: await challenge(verifier), code_challenge_method: "S256" }),
    // Sunucuya bağlamada izin ekranı her seferinde görünür.
    prompt: bot ? "consent" : provider === "discord" ? "none" : "select_account",
  });
  return { url: `${c.authorize}?${q}`, state };
}

/** Tek kullanımlık: dönüşte alınır ve silinir. */
export async function takeState(kv: Kv, state: string): Promise<OAuthState | null> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(state)) return null;
  const v = await kv.get<OAuthState>(stateKey(state));
  if (v) await kv.del(stateKey(state));
  return v;
}

/** Dönüşteki kodu belirtece, belirteci kullanıcı kimliğine çevirir. */
export async function finishOAuth(
  s: OAuthState,
  code: string,
  origin: string,
  http: typeof fetch = fetch,
): Promise<Identity | null> {
  const c = config(s.provider);
  if (!c.id || !c.secret) return null;
  const tokenRes = await http(c.token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: origin + callbackPath,
      client_id: c.id,
      client_secret: c.secret,
      ...(s.verifier ? { code_verifier: s.verifier } : {}),
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!tokenRes.ok) {
    // Yalnız durum ve hata kodu yazılır; gizli değerler asla.
    const err = ((await tokenRes.json().catch(() => ({}))) as { error?: unknown }).error;
    console.error(`oauth ${s.provider}: token ${tokenRes.status} ${typeof err === "string" ? err : ""}`);
    return null;
  }
  const token = (await tokenRes.json()) as { access_token?: string };
  if (!token.access_token) return null;
  const userRes = await http(c.user, {
    headers: { authorization: `Bearer ${token.access_token}`, accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });
  if (!userRes.ok) {
    console.error(`oauth ${s.provider}: user ${userRes.status}`);
    return null;
  }
  const id = c.identity((await userRes.json()) as Record<string, unknown>);
  return id && s.provider === "discord-bot" ? { ...id, accessToken: token.access_token } : id;
}
