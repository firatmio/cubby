/**
 * Kök `/`: Cubby'nin tanıtım sitesi (`lib/site.ts`); `/privacy` (`?privacy=1`) gizlilik, `/terms`
 * (`?terms=1`) kullanım koşulları, `/download` (`?download=1`) indirme sayfası, `/catalog.json`
 * (`?catalog=1`) uygulamanın indirdiği mağaza kataloğu (`lib/catalog.ts`), `?probe=<port>` "İnternete aç"
 * denemesi (`lib/probe.ts`), `/rehber` ve `/guide` (`?guides`, `?guide=<ad>`) rehberler, `/sitemap.xml`
 * (`?sitemap=1`) site haritası (`lib/guides.ts`). `POST ?report=1` (`/api/report`) uygulamanın hata raporları
 * (`lib/errors.ts`). `/contributors` (`?contributors=1`) katkıda bulunanlar, `/contributors/<id>`
 * (`?contributor=<id>`) profil fotoğrafları (`lib/contributors.ts`). Bilinmeyen her adres (vercel.json'daki son kural → `?notfound=1`) 404.
 */

import { catalogJson } from "../lib/catalog.js";
import { avatarResponse, contributors, contributorsPage } from "../lib/contributors.js";
import { db } from "../lib/db.js";
import { downloadPage } from "../lib/download-page.js";
import { handleReport, MAX_BODY, REPORT_IP_RULES } from "../lib/errors.js";
import { guidePage, guidesPage, sitemapXml } from "../lib/guides.js";
import { notFoundPage } from "../lib/html.js";
import { error, hasSession, html, json, newNonce, originOf, readJson } from "../lib/http.js";
import { langOf, rememberLang } from "../lib/i18n.js";
import { sendMail } from "../lib/mail.js";
import { PRIVACY_CONTACT, privacyPage } from "../lib/privacy.js";
import { isIpv4, parsePort, probe } from "../lib/probe.js";
import { latestRelease } from "../lib/release.js";
import { allowed, allowedKey, clientIp, PROBE_RULES } from "../lib/store.js";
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
  if (q.has("sitemap"))
    return new Response(sitemapXml(origin), {
      headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
    });
  if (q.has("guides")) return rememberLang(req, html(guidesPage(lang, origin, user)));
  const guide = q.get("guide");
  if (guide !== null) {
    const page = guidePage(lang, guide, origin, user);
    return page ? rememberLang(req, html(page)) : html(notFoundPage(lang, origin, user), 404);
  }
  if (q.has("probe")) return probeResponse(req, q.get("probe"));
  if (q.has("notfound")) return html(notFoundPage(lang, origin, user), 404);
  if (q.has("privacy")) return rememberLang(req, html(privacyPage(lang, origin, user)));
  if (q.has("download")) {
    const nonce = newNonce();
    return rememberLang(req, html(downloadPage(lang, origin, await latestRelease(), user, nonce), 200, nonce));
  }
  const face = q.get("contributor");
  if (face !== null) return avatarResponse(face, await contributors());
  if (q.has("contributors")) return rememberLang(req, html(contributorsPage(lang, origin, await contributors(), user)));
  if (q.has("terms")) return rememberLang(req, html(termsPage(lang, origin, user)));
  const nonce = newNonce();
  return rememberLang(req, html(sitePage(lang, origin, await latestRelease(), nonce, user), 200, nonce));
}

/** Bağlantı denetleyicileri ve bazı botlar önce yalnız başlıkları sorar. */
export async function HEAD(req: Request): Promise<Response> {
  const r = await GET(req);
  return new Response(null, { status: r.status, headers: r.headers });
}

export async function POST(req: Request): Promise<Response> {
  if (!new URL(req.url).searchParams.has("report")) return error("not_found", 404);
  if (!(await allowed(req, "report", REPORT_IP_RULES))) return error("rate_limited", 429);
  const r = await handleReport(await readJson(req, MAX_BODY), Math.floor(Date.now() / 1000), {
    db: db(),
    limit: allowedKey,
    mail: sendMail,
    mailTo: PRIVACY_CONTACT,
    origin: originOf(req),
  });
  return json(r.body, r.status);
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
