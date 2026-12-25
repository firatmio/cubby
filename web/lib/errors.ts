/**
 * Hata raporları (`POST /api/report`): uygulama, oyuncu izin verdiyse çökmeleri ve hataları gönderir
 * (`src-tauri/src/reports.rs`). Aynı hatalar parmak iziyle tek grupta toplanır; kurucu `/errors`'ta
 * görür (`errors-page.ts`), yeni bir tür çıkınca e-posta gider.
 *
 * Uç herkese açık ve uygulama açık kaynak: gelen her şey güvenilmeyen girdidir. Uygulama kişisel
 * bilgileri göndermeden temizler; `scrub` burada ikinci kez yapar.
 */

import type { Db } from "./db.js";
import { compareVersions } from "./update.js";
import type { Mail } from "./mail.js";
import type { Window } from "./store.js";

export const KINDS = ["panic", "exit", "ui", "game", "server", "background", "command"] as const;
export type Kind = (typeof KINDS)[number];
/** E-posta gönderilen türler; arka plan ve komut hatalarının çoğu beklenen durumlardır (ağ yok, kod yanlış). */
export const MAIL_KINDS: readonly Kind[] = ["panic", "exit", "ui", "game", "server"];

export const KEEP_DAYS = 90;
/** Grup başına saklanan rapor: kurulum başına ve toplam. */
const KEEP_PER_INSTALL = 5;
const KEEP_PER_GROUP = 200;
export const MAX_BODY = 64 * 1024;
const MAX_BATCH = 20;

export const REPORT_IP_RULES: [number, Window][] = [
  [20, "1 m"],
  [300, "1 d"],
];
export const REPORT_INSTALL_RULES: [number, Window][] = [[150, "1 d"]];
/** Bütün kurulumlar: uç kötüye kullanılırsa veritabanı dolmasın. */
export const REPORT_ALL_RULES: [number, Window][] = [[5000, "1 d"]];
export const MAIL_RULES: [number, Window][] = [[5, "1 h"]];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}(-[0-9A-Za-z.]{1,30})?$/;

export interface Context {
  os?: string;
  lang?: string;
  mc?: string;
  loader?: string;
  launcher?: string;
  exitCode?: string;
  /** Kontrolcü sorunu kendisi düzeltti mi. */
  fixed?: boolean;
  culprits?: string[];
  mods?: string[];
}

export interface Report {
  id: string;
  kind: Kind;
  place: string;
  message: string;
  trace: string;
  count: number;
  version: string;
  /** saniye */
  at: number;
  context: Context;
}

/** Uygulamanın temizliğinden kaçan olursa: e-posta, IP, kullanıcı klasörü, uzun anahtar, kontrol karakteri. */
export function scrub(s: string): string {
  return s
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "<e-posta>")
    .replace(/([A-Za-z]:)?([\\/]{1,2})(Users|home)[\\/]{1,2}[^\\/\r\n"':<>|]+/gi, "~")
    .replace(/\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g, "<ip>")
    .replace(/\b[0-9a-f]{32,}\b/gi, "<anahtar>");
}

const text = (v: unknown, max: number) => (typeof v === "string" ? scrub(v).trim().slice(0, max) : "");
const list = (v: unknown, max: number) =>
  Array.isArray(v)
    ? v
        .slice(0, max)
        .map((x) => text(x, 80))
        .filter(Boolean)
    : [];

function parseContext(v: unknown): Context {
  const c = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: Context = {};
  for (const k of ["os", "lang", "mc", "loader", "launcher", "exitCode"] as const) {
    const s = text(c[k], 60);
    if (s) out[k] = s;
  }
  if (typeof c.fixed === "boolean") out.fixed = c.fixed;
  const culprits = list(c.culprits, 20);
  const mods = list(c.mods, 300);
  if (culprits.length) out.culprits = culprits;
  if (mods.length) out.mods = mods;
  return out;
}

export function parseInstall(v: unknown): string | null {
  return typeof v === "string" && UUID.test(v) ? v : null;
}

/** Tek rapor; bozuksa null (diğerleri yine alınır). */
export function parseReport(v: unknown, now: number): Report | null {
  if (!v || typeof v !== "object") return null;
  const r = v as Record<string, unknown>;
  const id = parseInstall(r.id);
  const place = text(r.place, 120);
  const message = text(r.message, 1000);
  if (!id || !place || !message) return null;
  if (!KINDS.includes(r.kind as Kind)) return null;
  if (typeof r.version !== "string" || !VERSION.test(r.version)) return null;
  const count = Number.isInteger(r.count) ? Math.min(Math.max(r.count as number, 1), 1000) : 1;
  // Bilgisayarın saati yanlış olabilir: gelecekte ya da çok eskide görünmesin.
  const at = Number.isInteger(r.at) ? Math.min(Math.max(r.at as number, now - KEEP_DAYS * 86400), now) : now;
  return { id, kind: r.kind as Kind, place, message, trace: text(r.trace, 12_000), count, version: r.version, at, context: parseContext(r.context) };
}

/** Değişken kısımlar atılır: aynı hata farklı sayı, yol ya da adla gelince ayrı grup olmasın. */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "<url>")
    .replace(/(?:[a-z]:|~)?(?:[\\/][^\\/\s:"']+)+/g, "<yol>")
    .replace(/"[^"]*"|'[^']*'|“[^”]*”|`[^`]*`/g, "<ad>")
    .replace(/0x[0-9a-f]+|\b[0-9a-f]{8,}\b/g, "<n>")
    .replace(/\d+/g, "<n>")
    .replace(/\s+/g, " ")
    .trim();
}

export async function fingerprint(r: Pick<Report, "kind" | "place" | "message" | "trace">): Promise<string> {
  const frames = r.trace.split("\n").filter((l) => l.trim()).slice(0, 4).map(normalize);
  // Yer kaynak dosyasıdır (`src/a.rs:10`): yalnız satır numarası atılır, dosya adı ayırt eder.
  const key = [r.kind, r.place.toLowerCase().replace(/\d+/g, "<n>"), normalize(r.message).slice(0, 300), ...frames].join("\n");
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return Buffer.from(h).toString("hex").slice(0, 32);
}

/** Raporu gruba yazar. Dönen: yeni mi (aynı numara ikinci kez gelirse sayılmaz). */
export async function saveReport(d: Db, install: string, r: Report): Promise<boolean> {
  const title = r.message.split("\n")[0].slice(0, 200);
  const [g] = await d.query<{ id: string; status: string; resolved_version: string | null; first_version: string; last_version: string }>(
    `insert into error_groups (fingerprint, kind, place, title, first_version, last_version)
     values ($1, $2, $3, $4, $5, $5)
     on conflict (fingerprint) do update set fingerprint = excluded.fingerprint
     returning id, status, resolved_version, first_version, last_version`,
    [await fingerprint(r), r.kind, r.place, title, r.version],
  );
  const added = await d.query(
    `insert into error_reports (id, group_id, install, version, count, message, trace, context, happened_at)
     values ($1::uuid, $2, $3::uuid, $4, $5, $6, $7, $8::jsonb, to_timestamp($9)) on conflict (id) do nothing returning id`,
    [r.id, g.id, install, r.version, r.count, r.message, r.trace, JSON.stringify(r.context), r.at],
  );
  if (!added.length) return false;
  const back = g.status === "resolved" && !!g.resolved_version && compareVersions(r.version, g.resolved_version) > 0;
  await d.query(
    `update error_groups set count = count + $2, last_seen = now(),
       first_version = $3, last_version = $4,
       status = case when $5::boolean then 'open' else status end,
       resolved_version = case when $5::boolean then null else resolved_version end,
       mailed_at = case when $5::boolean then null else mailed_at end
     where id = $1`,
    [
      g.id,
      r.count,
      compareVersions(r.version, g.first_version) < 0 ? r.version : g.first_version,
      compareVersions(r.version, g.last_version) > 0 ? r.version : g.last_version,
      back,
    ],
  );
  // Bir bilgisayarda sürekli yinelenen hata diğer kurulumların raporlarını itmesin.
  await d.query(
    `delete from error_reports where id in (
       select id from (
         select id, row_number() over (partition by install order by at desc) as mine, row_number() over (order by at desc) as n
         from error_reports where group_id = $1
       ) x where mine > ${KEEP_PER_INSTALL} or n > ${KEEP_PER_GROUP}
     )`,
    [g.id],
  );
  return true;
}

const dropEmpty = (d: Db) =>
  d.query(`delete from error_groups g where last_seen < now() - interval '1 minute' and not exists (select 1 from error_reports r where r.group_id = g.id)`);

/** 90 günden eski raporlar ve raporu kalmayan gruplar silinir. */
export async function purgeReports(d: Db): Promise<void> {
  await d.query(`delete from error_reports where at < now() - interval '${KEEP_DAYS} days'`);
  await dropEmpty(d);
}

/** Oyuncu raporları kapattı: bu kurulumun gönderdikleri silinir. */
export async function forgetInstall(d: Db, install: string): Promise<void> {
  await d.query(
    `with gone as (delete from error_reports where install = $1::uuid returning group_id)
     delete from error_groups g where g.id in (select group_id from gone)
       and not exists (select 1 from error_reports r where r.group_id = g.id and r.install <> $1::uuid)`,
    [install],
  );
}

export interface ReportDeps {
  db: Db;
  /** Kurulum ve toplam sınırı. */
  limit: (name: string, key: string, rules: [number, Window][]) => Promise<boolean>;
  mail: (m: Mail) => Promise<void>;
  mailTo: string;
  origin: string;
}

export async function handleReport(body: Record<string, unknown> | null, now: number, deps: ReportDeps): Promise<{ status: number; body: unknown }> {
  const install = parseInstall(body?.install);
  if (!body || !install) return { status: 400, body: { error: "bad_request" } };
  if (body.forget === true) {
    await forgetInstall(deps.db, install);
    return { status: 200, body: { ok: true } };
  }
  if (!Array.isArray(body.reports) || !body.reports.length || body.reports.length > MAX_BATCH) return { status: 400, body: { error: "bad_request" } };
  if (!(await deps.limit("report-install", install, REPORT_INSTALL_RULES)) || !(await deps.limit("report-all", "all", REPORT_ALL_RULES))) {
    return { status: 429, body: { error: "rate_limited" } };
  }
  let saved = 0;
  for (const raw of body.reports) {
    const r = parseReport(raw, now);
    if (r && (await saveReport(deps.db, install, r))) saved++;
  }
  if (saved) {
    if (Math.random() < 0.05) await purgeReports(deps.db);
    // E-posta gitmese de rapor kaydedildi: uygulama yeniden göndermesin.
    await notify(deps).catch((e) => console.error("[report] mail", e));
  }
  return { status: 200, body: { ok: true, saved } };
}

/** Haberi verilmemiş gruplar tek e-postada; saatlik sınır dolduysa sonraki rapora kalır. */
export async function notify(deps: ReportDeps): Promise<void> {
  const kinds = MAIL_KINDS.map((k) => `'${k}'`).join(", ");
  const pending = `mailed_at is null and status = 'open' and kind in (${kinds})`;
  if (!(await deps.db.query(`select 1 from error_groups where ${pending} limit 1`)).length) return;
  if (!(await deps.limit("report-mail", "all", MAIL_RULES))) return;
  // Önce işaretlenir: aynı anda gelen iki istek aynı haberi iki kez göndermesin.
  const rows = await deps.db.query<GroupRow>(
    `update error_groups set mailed_at = now() where ${pending} returning ${GROUP_COLUMNS}`,
  );
  if (!rows.length) return;
  try {
    await deps.mail(errorMail(deps.mailTo, deps.origin, rows.map(toGroup)));
  } catch (e) {
    await deps.db.query(`update error_groups set mailed_at = null where id = any($1::bigint[])`, [rows.map((r) => r.id)]);
    throw e;
  }
}

export const KIND_LABEL: Record<Kind, { tr: string; en: string }> = {
  panic: { tr: "Cubby çöktü", en: "Cubby crashed" },
  exit: { tr: "Düzgün kapanmadı", en: "Unclean exit" },
  ui: { tr: "Arayüz hatası", en: "Interface error" },
  game: { tr: "Oyun çöktü", en: "Game crashed" },
  server: { tr: "Sunucu çöktü", en: "Server crashed" },
  background: { tr: "Arka plan", en: "Background" },
  command: { tr: "Gösterilen hata", en: "Shown to player" },
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Kurucuya giden haber (yalnız Türkçe: tek okuyanı var). */
export function errorMail(to: string, origin: string, groups: Group[]): Mail {
  const shown = groups.slice(0, 20);
  const line = (g: Group) => `${KIND_LABEL[g.kind].tr}: ${g.title}`;
  const subject = groups.length === 1 ? `Cubby hatası · ${line(groups[0])}`.slice(0, 150) : `Cubby: ${groups.length} yeni hata`;
  const more = groups.length - shown.length;
  const textLines = shown.map((g) => `${line(g)}\n${g.place} · ${g.lastVersion}\n${origin}/errors/${g.id}`);
  if (more > 0) textLines.push(`ve ${more} hata daha: ${origin}/errors`);
  const rows = shown
    .map(
      (g) =>
        `<p style="margin:0 0 16px"><a href="${esc(`${origin}/errors/${g.id}`)}"><b>${esc(line(g))}</b></a><br><small>${esc(`${g.place} · ${g.lastVersion}`)}</small></p>`,
    )
    .join("");
  return {
    to,
    subject: subject.replace(/[\r\n]+/g, " "),
    text: textLines.join("\n\n"),
    html: `<!doctype html><html lang="tr"><body style="padding:24px;font-family:'Segoe UI',system-ui,sans-serif">${rows}${more > 0 ? `<p>ve ${more} hata daha</p>` : ""}</body></html>`,
  };
}

// --- Kurucu sayfası ---

/** Hata sayfasını yalnız "Kurucu" rozetinin sahibi açar (tek hesapta olabilir, 006_unique_specials.sql). */
export async function isFounder(d: Db, accountId: string): Promise<boolean> {
  return (await d.query(`select 1 from emblem_specials where account_id = $1::uuid and special = 'founder'`, [accountId])).length > 0;
}

export interface Group {
  id: number;
  kind: Kind;
  place: string;
  title: string;
  count: number;
  installs: number;
  /** saniye */
  firstSeen: number;
  lastSeen: number;
  firstVersion: string;
  lastVersion: string;
  resolved: boolean;
}

interface GroupRow {
  id: string;
  kind: Kind;
  place: string;
  title: string;
  count: number;
  installs: number;
  first_seen: number;
  last_seen: number;
  first_version: string;
  last_version: string;
  status: string;
}

const GROUP_COLUMNS = `id, kind, place, title, count,
  (select count(distinct r.install) from error_reports r where r.group_id = error_groups.id)::int as installs,
  extract(epoch from first_seen)::float8 as first_seen, extract(epoch from last_seen)::float8 as last_seen,
  first_version, last_version, status`;

const toGroup = (r: GroupRow): Group => ({
  id: Number(r.id),
  kind: r.kind,
  place: r.place,
  title: r.title,
  count: r.count,
  installs: r.installs,
  firstSeen: Math.floor(r.first_seen),
  lastSeen: Math.floor(r.last_seen),
  firstVersion: r.first_version,
  lastVersion: r.last_version,
  resolved: r.status === "resolved",
});

/** `crashes`: e-posta gelen türler. */
export const TABS = ["crashes", "background", "command", "resolved"] as const;
export type Tab = (typeof TABS)[number];

export interface Filter {
  tab: Tab;
  version: string | null;
  /** Rapor kodu: kurulum numarasının ilk 6 karakteri. */
  code: string | null;
}

export function parseFilter(q: URLSearchParams): Filter {
  const tab = q.get("tab") as Tab;
  const version = q.get("version")?.trim() ?? "";
  const code = q.get("code")?.trim().toLowerCase() ?? "";
  return {
    tab: TABS.includes(tab) ? tab : "crashes",
    version: VERSION.test(version) ? version : null,
    code: /^[0-9a-f]{6}$/.test(code) ? code : null,
  };
}

export async function listGroups(d: Db, f: Filter): Promise<Group[]> {
  const kinds: readonly Kind[] = f.tab === "crashes" ? MAIL_KINDS : f.tab === "resolved" ? KINDS : [f.tab];
  const rows = await d.query<GroupRow>(
    `select ${GROUP_COLUMNS} from error_groups
     where status = $1 and kind = any($2::text[])
       and (($3::text is null and $4::text is null) or exists (
         select 1 from error_reports r where r.group_id = error_groups.id
           and ($3::text is null or r.version = $3) and ($4::text is null or left(r.install::text, 6) = $4)))
     order by last_seen desc limit 200`,
    [f.tab === "resolved" ? "resolved" : "open", [...kinds], f.version, f.code],
  );
  return rows.map(toGroup);
}

export async function versionsSeen(d: Db): Promise<string[]> {
  const rows = await d.query<{ version: string }>(`select distinct version from error_reports`);
  return rows.map((r) => r.version).sort((a, b) => compareVersions(b, a)).slice(0, 30);
}

export interface SavedReport {
  code: string;
  version: string;
  count: number;
  message: string;
  trace: string;
  context: Context;
  /** saniye */
  at: number;
}

export async function groupDetail(d: Db, id: number): Promise<{ group: Group; reports: SavedReport[] } | null> {
  const [g] = await d.query<GroupRow>(`select ${GROUP_COLUMNS} from error_groups where id = $1`, [id]);
  if (!g) return null;
  const reports = await d.query<SavedReport>(
    `select left(install::text, 6) as code, version, count, message, trace, context, extract(epoch from happened_at)::float8 as at
     from error_reports where group_id = $1 order by error_reports.at desc limit 20`,
    [id],
  );
  return { group: toGroup(g), reports: reports.map((r) => ({ ...r, at: Math.floor(r.at) })) };
}

export async function setResolved(d: Db, id: number, resolved: boolean): Promise<void> {
  await d.query(
    `update error_groups set status = $2, resolved_version = case when $2 = 'resolved' then last_version end where id = $1`,
    [id, resolved ? "resolved" : "open"],
  );
}
