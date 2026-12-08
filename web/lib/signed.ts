/**
 * Cihazın imzalı istekleri (ortak dünya, hesap): gövde `{payload, sig}`. İmzalanan, `payload` metninin
 * baytlarının kendisi (JSON biçim farkı sorun olmaz); anahtar cihazın iroh anahtarı (Ed25519), açık
 * anahtarı `device` alanında. Nonce'un daha önce görülmediğini çağıran denetler (Redis).
 */

/** İmzalı isteğin saati bu kadar saparsa reddedilir. */
export const MAX_SKEW_SECONDS = 300;

/** iroh `EndpointId`: 64 haneli küçük harf hex, Ed25519 açık anahtarı. */
export const isDevice = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);

export interface SignedBase {
  v: 1;
  action: string;
  device: string;
  /** Unix saniye. */
  t: number;
  /** 16 bayt hex: aynı istek ikinci kez kabul edilmez. */
  nonce: string;
}

export type SignedError = "bad_request" | "bad_signature" | "stale";

const fromHex = (h: string) => Uint8Array.from(h.match(/../g)!.map((b) => parseInt(b, 16)));

/**
 * İmza, saat ve ortak alanlar geçerliyse içerik (diğer alanlar denetlenmemiş hâliyle), değilse hatanın
 * adı. `max`: `payload` metninin en çok uzunluğu.
 */
export async function verifyPayload(
  body: Record<string, unknown> | null,
  now: number,
  max = 1024,
): Promise<(SignedBase & Record<string, unknown>) | SignedError> {
  if (!body || typeof body.payload !== "string" || typeof body.sig !== "string") return "bad_request";
  if (body.payload.length > max || !/^[0-9a-f]{128}$/.test(body.sig)) return "bad_request";
  let p: Record<string, unknown>;
  try {
    const parsed = JSON.parse(body.payload);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "bad_request";
    p = parsed as Record<string, unknown>;
  } catch {
    return "bad_request";
  }
  if (
    p.v !== 1 ||
    typeof p.action !== "string" ||
    !isDevice(p.device) ||
    !Number.isInteger(p.t) ||
    typeof p.nonce !== "string" ||
    !/^[0-9a-f]{32}$/.test(p.nonce)
  ) {
    return "bad_request";
  }
  if (Math.abs(now - (p.t as number)) > MAX_SKEW_SECONDS) return "stale";
  try {
    const key = await crypto.subtle.importKey("raw", fromHex(p.device as string), { name: "Ed25519" }, false, ["verify"]);
    const ok = await crypto.subtle.verify({ name: "Ed25519" }, key, fromHex(body.sig), new TextEncoder().encode(body.payload));
    if (!ok) return "bad_signature";
  } catch {
    return "bad_signature";
  }
  return p as SignedBase & Record<string, unknown>;
}
