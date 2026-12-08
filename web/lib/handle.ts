/** Hesap adı (`@ad`) ve görünen ad kuralları; uygulama ve web aynı kuralları kullanır. */

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
export const DISPLAY_MAX = 32;
/** Hazır avatar sayısı (`preset:0` … `preset:7`). */
export const PRESETS = 8;

/** Sitenin yolları ve karışıklık yaratacak adlar. */
const RESERVED = new Set([
  "about", "account", "accounts", "admin", "administrator", "api", "app", "auth", "cubby", "cubbyapp",
  "download", "giris", "help", "hesap", "invite", "invites", "join", "link", "login", "logout", "me",
  "mod", "moderator", "official", "privacy", "profile", "quacomes", "root", "settings", "signup",
  "support", "system", "u", "user", "users", "www",
]);

/** Biçim: küçük harfe çevrilir, baştaki `@` atılır. Geçersizse null. */
export function normalizeHandle(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const h = input.trim().replace(/^@/, "").toLowerCase();
  if (h.length < HANDLE_MIN || h.length > HANDLE_MAX) return null;
  if (!/^[a-z0-9](?:[a-z0-9_]|\.(?!\.))*[a-z0-9_]$/.test(h)) return null;
  return h;
}

export const isReserved = (h: string) => RESERVED.has(h.replace(/[._]/g, ""));

/** Görünen ad: denetim karakterleri atılır, kırpılır; boşsa null. */
export function cleanDisplay(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim().slice(0, DISPLAY_MAX);
  return s || null;
}

/** `preset:<n>` ya da `skin`. */
export function parseAvatar(v: unknown): string | null {
  if (v === "skin") return v;
  if (typeof v !== "string") return null;
  const m = /^preset:(\d)$/.exec(v);
  return m && Number(m[1]) < PRESETS ? v : null;
}

/** Cihazın adı ("Masaüstü", "Laptop"): en çok 32 karakter. */
export const cleanLabel = (v: unknown) => cleanDisplay(v);
