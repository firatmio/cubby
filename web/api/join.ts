/**
 * Davet sayfası: `/join/:code` ve `/join?code=` (vercel.json → /api/join). Kodsuz `/join` kodun
 * yazıldığı Katıl sayfası (`lib/join-page.ts`).
 */

import { avatarUrl } from "../lib/avatar.js";
import { BIRD_CODE, BIRD_PATH } from "../lib/bird.js";
import { normalizeCode } from "../lib/code.js";
import { invitePage, messagePage } from "../lib/html.js";
import { joinPage } from "../lib/join-page.js";
import { hasSession, html, newNonce, originOf } from "../lib/http.js";
import { langOf, rememberLang, TEXT } from "../lib/i18n.js";
import { loadPreview } from "../lib/preview.js";
import { formatSize, latestRelease } from "../lib/release.js";
import { LOOKUP_RULES, allowed } from "../lib/store.js";
import { viewerOf } from "../lib/viewer.js";

export async function GET(req: Request): Promise<Response> {
  const { lang } = langOf(req);
  const t = TEXT[lang];
  const origin = originOf(req);
  const user = hasSession(req) ? "session" : null;
  const raw = new URL(req.url).searchParams.get("code");
  if (!raw?.trim()) {
    const nonce = newNonce();
    const me = await viewerOf(req);
    return rememberLang(req, html(joinPage(lang, origin, nonce, user, me && avatarUrl(me)), 200, nonce));
  }
  const code = normalizeCode(raw);
  if (!code) return html(messagePage(lang, origin, t.notFoundTitle, t.badCodeText, true, user), 404);
  // Örneklerdeki kod: kuşun sayfası oturuma bakar, onu `/api/account` verir.
  if (code === BIRD_CODE) return new Response(null, { status: 307, headers: { location: BIRD_PATH, "cache-control": "no-store" } });
  if (!(await allowed(req, "lookup", LOOKUP_RULES))) {
    return html(messagePage(lang, origin, t.notFoundTitle, t.tooMany, false, user), 429);
  }
  const me = await viewerOf(req);
  const [preview, release] = await Promise.all([loadPreview(code, { viewer: me }), latestRelease()]);
  if (!preview) return html(messagePage(lang, origin, t.notFoundTitle, t.notFoundText, true, user), 404);

  const nonce = newNonce();
  return rememberLang(req, html(
    invitePage({
      lang,
      origin,
      code,
      ...preview,
      viewer: me && avatarUrl(me),
      downloadSize: release ? formatSize(release.size) : "",
      nonce,
      user,
    }),
    200,
    nonce,
  ));
}
