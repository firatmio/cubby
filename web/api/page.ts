/**
 * Kök `/`: Cubby'nin tanıtım sitesi (`lib/site.ts`); `/privacy` (`?privacy=1`) gizlilik, `/terms`
 * (`?terms=1`) kullanım koşulları, `/download` (`?download=1`) indirme sayfası, `/catalog.json`
 * (`?catalog=1`) uygulamanın indirdiği mağaza kataloğu (`lib/catalog.ts`), `?probe=<port>` "İnternete aç"
 * denemesi (`lib/probe.ts`). Bilinmeyen her adres (vercel.json'daki son kural → `?notfound=1`) 404.
 */

import { catalogJson } from "../lib/catalog.js";
import { downloadPage } from "../lib/download-page.js";
import { notFoundPage } from "../lib/html.js";
import { hasSession, html, newNonce, originOf } from "../lib/http.js";
import { langOf, rememberLang } from "../lib/i18n.js";
import { privacyPage } from "../lib/privacy.js";
import { isIpv4, parsePort, probe } from "../lib/probe.js";
import { latestRelease } from "../lib/release.js";
import { allowed, clientIp, PROBE_RULES } from "../lib/store.js";
import { sitePage } from "../lib/site.js";
import { termsPage } from "../lib/terms.js";

export async function GET(req: Request): Promise<Response> {
  const { lang } = langOf(req);
  const origin = originOf(req);
  const user = hasSession(req) ? "session" : null;
  const q = new URL(req.url).searchParams;
  if (q.has("catalog"))
    // Kısa CDN önbelleği: yeni eşya birkaç dakikada görünür; site düşse de eskisi bir gün daha verilir.
    return new Response(JSON.stringify(catalogJson()), {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60, s-maxage=300, stale-while-revalidate=86400" },
    });
  if (q.has("probe")) return probeResponse(req, q.get("probe"));
  if (q.has("notfound")) return html(notFoundPage(lang, origin, user), 404);
  if (q.has("privacy")) return rememberLang(req, html(privacyPage(lang, origin, user)));
  if (q.has("download")) return rememberLang(req, html(downloadPage(lang, origin, await latestRelease(), user)));
  if (q.has("terms")) return rememberLang(req, html(termsPage(lang, origin, user)));
  const nonce = newNonce();
  return rememberLang(req, html(sitePage(lang, origin, await latestRelease(), nonce, user), 200, nonce));
}

/** İsteği yapanın kendi dış IP'sine bağlanmayı dener; başka adres verilemez. */
async function probeResponse(req: Request, portParam: string | null): Promise<Response> {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  const port = parsePort(portParam);
  if (port === null) return json({ error: "port" }, 400);
  const ip = clientIp(req);
  if (!isIpv4(ip)) return json({ error: "ipv4" }, 400);
  if (!(await allowed(req, "probe", PROBE_RULES))) return json({ error: "rate" }, 429);
  return json({ open: await probe(ip, port) });
}
