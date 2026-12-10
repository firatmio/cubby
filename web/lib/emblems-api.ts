/**
 * Kupaların kazanılması: dünyayı açan Cubby oyuncuların değerlerini raporlar (`emblems.report`), her
 * değer onu kazanan oyuncunun hesabına yazılır. Oyuncu cihaz anahtarıyla tanınır (davetle gelen her
 * bağlantı Cubby'den geçer); hesabı olmayan oyuncu atlanır. Durum `emblems.me`, vitrin `emblems.shelf`.
 *
 * Değerler dünya başına en büyüğü olarak tutulur ve yalnız artar. Rapor uydurulabilir (cihaz kendi
 * imzalar); bu yüzden her kupada tek raporda en fazla artış ve en fazla değer sınırlıdır.
 */

import { normalizeCode } from "./code.js";
import { reportPlay } from "./credits.js";
import type { Db } from "./db.js";
import { SHELF_MAX, SPECIALS, TROPHIES } from "./emblems-data.js";
import { ownedKeys, type EmblemState } from "./emblems.js";

/** Oyundan gelen kupalar (oyuncu başına) ve dünyanın sahibine yazılanlar. */
export const GAME_TROPHIES = TROPHIES.filter((t) => t.source === "game").map((t) => t.id);

/**
 * Akıl sınırları: `step` tek raporda en fazla artış, `max` bir dünyadaki en büyük değer. Rapor en
 * sık 10 dakikada bir gelir; sınırlar gerçek oyunun çok üstünde ama uydurmayı sınırlar.
 */
export const LIMITS: Record<string, { step: number; max: number }> = {
  miner: { step: 2_000, max: 1_000_000 },
  explorer: { step: 500, max: 100_000 },
  warrior: { step: 10_000, max: 10_000_000 },
  dragon: { step: 10, max: 10_000 },
  nether: { step: 500, max: 1_000_000 },
  crowd: { step: 200, max: 200 },
  night: { step: 2, max: 100_000 },
};

/** Bir raporda en çok bu kadar oyuncu ve ağırlanan cihaz. */
export const MAX_REPORT_PLAYERS = 64;

const DEVICE = /^[0-9a-f]{64}$/;
/** Dünyanın kimliği (uygulamadaki dünya kimliği: harf, rakam, `-`, `_`). */
const WORLD = /^[A-Za-z0-9_-]{1,64}$/;

/** Kupa adı → geçerli değer (tamsayı, negatif değil); geçersizler atlanır. */
function cleanStats(v: unknown, allowed: string[]): Record<string, number> | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(v as Record<string, unknown>)) {
    if (!allowed.includes(k) || typeof n !== "number" || !Number.isFinite(n) || n < 0) continue;
    out[k] = Math.floor(n);
  }
  return out;
}

/** Değeri sınırlar içinde yazar: yeni satır en çok `max`, var olan en çok `step` kadar artar. */
async function put(d: Db, account: string, world: string, stats: Record<string, number>) {
  const ids = Object.keys(stats);
  if (!ids.length) return;
  await d.query(
    `with s as (
       select * from unnest($3::text[], $4::bigint[], $5::bigint[], $6::bigint[]) as s(trophy, value, step, cap) where value > 0
     )
     insert into emblem_progress as p (account_id, trophy, world, value)
     select $1::uuid, s.trophy, $2, least(s.value, s.cap) from s
     on conflict (account_id, trophy, world) do update set
       value = greatest(p.value, least(excluded.value, p.value + (select s.step from s where s.trophy = p.trophy))),
       updated_at = case when excluded.value > p.value then now() else p.updated_at end`,
    [account, world, ids, ids.map((k) => stats[k]), ids.map((k) => LIMITS[k].step), ids.map((k) => LIMITS[k].max)],
  );
}

export type ReportResult = "ok" | "bad_request";

/** Oynama süresi için: Redis ve saat (verilmezse süre yazılmaz). */
export interface PlayDeps {
  kv: Parameters<typeof reportPlay>[1];
  now: number;
}

/**
 * `emblems.report {world, code?, players: [{self?|device?, stats?, play?}], host?: {guests?, crowd?, night?}}`.
 * `self` raporlayan cihazın oyuncusu; `device` davetle gelenin cihazı. `host` dünyanın sahibine yazılır.
 * `play`: son rapordan beri etkin dakika; `code` dünyanın davet kodu (misafirin kendi cihazıyla
 * karşılaştırılır, `credits.ts` `reportPlay`).
 */
export async function report(d: Db, me: string, device: string, body: Record<string, unknown>, play?: PlayDeps): Promise<ReportResult> {
  if (typeof body.world !== "string" || !WORLD.test(body.world)) return "bad_request";
  const world = `${device}:${body.world}`;
  const players = body.players ?? [];
  if (!Array.isArray(players) || players.length > MAX_REPORT_PLAYERS) return "bad_request";

  // Cihaz → hesap: hesabı olmayan oyuncu atlanır.
  const keys = players
    .map((p) => (p as { device?: unknown })?.device)
    .filter((k): k is string => typeof k === "string" && DEVICE.test(k));
  const owners = new Map<string, string>();
  if (keys.length) {
    const rows = await d.query<{ key: string; account_id: string }>("select key, account_id from devices where key = any($1::text[])", [keys]);
    for (const r of rows) owners.set(r.key, r.account_id);
  }
  // Aynı hesap iki kez gelirse (iki cihaz) dünyadaki en büyük değer yazılır.
  const per = new Map<string, Record<string, number>>();
  const minutes: { account: string; minutes: number }[] = [];
  for (const p of players as { self?: unknown; device?: unknown; stats?: unknown; play?: unknown }[]) {
    const account = p?.self === true ? me : typeof p?.device === "string" ? owners.get(p.device) : undefined;
    if (account && typeof p?.play === "number" && Number.isFinite(p.play) && p.play > 0) minutes.push({ account, minutes: p.play });
    const stats = cleanStats(p?.stats, GAME_TROPHIES);
    if (!account || !stats) continue;
    const cur = per.get(account) ?? {};
    for (const [k, v] of Object.entries(stats)) cur[k] = Math.max(cur[k] ?? 0, v);
    per.set(account, cur);
  }
  for (const [account, stats] of per) await put(d, account, world, stats);
  const code = normalizeCode(typeof body.code === "string" ? body.code : null);
  if (play && code && minutes.length) await reportPlay(d, play.kv, me, world, code, minutes, play.now);

  const host = body.host as { guests?: unknown; crowd?: unknown; night?: unknown } | undefined;
  if (host && typeof host === "object") {
    const own = cleanStats({ crowd: host.crowd, night: host.night }, ["crowd", "night"]);
    if (own) await put(d, me, world, own);
    if (Array.isArray(host.guests)) {
      const guests = host.guests.filter((k): k is string => typeof k === "string" && DEVICE.test(k)).slice(0, MAX_REPORT_PLAYERS);
      if (guests.length) {
        await d.query(
          `insert into emblem_hosted (host_id, guest_id)
           select distinct $1::uuid, account_id from devices where key = any($2::text[]) and account_id <> $1::uuid
           on conflict do nothing`,
          [me, guests],
        );
      }
    }
  }
  return "ok";
}

/** Son değişimin zamanı (ms); uygulama bunu arkadaş listesiyle görür, değişince durumu çeker. */
export async function emblemsAt(d: Db, me: string): Promise<number> {
  const [r] = await d.query<{ at: number | null }>(
    `select extract(epoch from greatest(
       (select max(updated_at) from emblem_progress where account_id = $1::uuid),
       (select max(created_at) from emblem_hosted where host_id = $1::uuid),
       (select max(granted_at) from emblem_specials where account_id = $1::uuid)
     ))::float8 * 1000 as at`,
    [me],
  );
  return Math.floor(r?.at ?? 0);
}

/** Hesabın amblem durumu: kupa değerleri (dünyaların toplamı), rozetler ve vitrin. */
export async function emblemState(d: Db, me: string): Promise<EmblemState> {
  const [progress, hosted, specials, acc] = await Promise.all([
    d.query<{ trophy: string; value: string | number }>(
      "select trophy, sum(value)::bigint as value from emblem_progress where account_id = $1::uuid group by trophy",
      [me],
    ),
    d.query<{ n: string | number }>("select count(*) as n from emblem_hosted where host_id = $1::uuid", [me]),
    d.query<{ special: string }>("select special from emblem_specials where account_id = $1::uuid", [me]),
    d.query<{ shelf: string[]; first: boolean }>(
      `select a.emblem_shelf as shelf, (select count(*) from accounts b where b.created_at < a.created_at) < 100 as first
       from accounts a where a.id = $1::uuid`,
      [me],
    ),
  ]);
  const p: Record<string, number> = {};
  for (const r of progress) p[r.trophy] = Number(r.value);
  // "Dolu ev" en kalabalık dünyanın değeridir, toplam değil.
  const crowd = await d.query<{ v: string | number | null }>(
    "select max(value) as v from emblem_progress where account_id = $1::uuid and trophy = 'crowd'",
    [me],
  );
  if (crowd[0]?.v != null) p.crowd = Number(crowd[0].v);
  const host = Number(hosted[0]?.n ?? 0);
  if (host > 0) p.host = host;
  const known = new Set(SPECIALS.map((s) => s.id));
  const sp = specials.map((r) => r.special).filter((s) => known.has(s));
  if (acc[0]?.first && !sp.includes("first")) sp.push("first");
  const state: EmblemState = { progress: p, specials: sp, shelf: [] };
  const owned = new Set(ownedKeys(state));
  state.shelf = (acc[0]?.shelf ?? []).filter((k) => owned.has(k)).slice(0, SHELF_MAX);
  return state;
}

/** Vitrini yazar: yalnız sahip olunan amblemler, en çok `SHELF_MAX`, tekrarsız. */
export async function setShelf(d: Db, me: string, keys: unknown): Promise<string[] | null> {
  if (!Array.isArray(keys) || keys.length > SHELF_MAX || keys.some((k) => typeof k !== "string")) return null;
  const owned = new Set(ownedKeys(await emblemState(d, me)));
  const list = [...new Set(keys as string[])];
  if (list.some((k) => !owned.has(k))) return null;
  await d.query("update accounts set emblem_shelf = $2::text[] where id = $1::uuid", [me, list]);
  return list;
}
