/**
 * Kupaların kazanılması: dünyayı açan Cubby oyuncuların değerlerini raporlar (`emblems.report`), her
 * değer onu kazanan oyuncunun hesabına yazılır. Oyuncu cihaz anahtarıyla tanınır (davetle gelen her
 * bağlantı Cubby'den geçer); hesabı olmayan oyuncu atlanır. Durum `emblems.me`, vitrin `emblems.shelf`.
 *
 * Değerler dünya başına en büyüğü olarak tutulur ve yalnız artar. Rapor uydurulabilir (cihaz kendi
 * imzalar; açık kaynak), bu yüzden uydurma yavaşlatılır ve sınırlanır:
 * - başka bir hesabın değeri yalnız o hesabın kendi cihazı aynı dünyada olduğunu söylüyorsa yazılır
 *   (`playingKey`, oynama süresindeki çapraz doğrulamanın aynısı);
 * - tek raporda en fazla `step` artış (yeni dünya da `step`'ten başlar), günde en fazla `day`;
 * - hesap başına iki rapor arasında en az `REPORT_GAP_MS` (arada gelenin değerleri sonraki rapora kalır;
 *   değerler birikimli olduğu için gerçek oyuncu bir şey kaybetmez, yalnız biraz gecikir).
 */

import { BIRD_BADGE } from "./bird.js";
import { normalizeCode } from "./code.js";
import { playingKey, reportPlay } from "./credits.js";
import { dayOf } from "./credits-data.js";
import type { Db } from "./db.js";
import { SHELF_MAX, SPECIALS, TROPHIES } from "./emblems-data.js";
import { ownedKeys, type EmblemState } from "./emblems.js";

/** Oyundan gelen kupalar (oyuncu başına) ve dünyanın sahibine yazılanlar. */
export const GAME_TROPHIES = TROPHIES.filter((t) => t.source === "game").map((t) => t.id);

/**
 * Sınırlar: `step` tek raporda en fazla artış, `day` bir hesabın bir günde en fazla artışı (bütün
 * dünyalarda), `max` bir dünyadaki en büyük değer. Gerçek oyunun üstünde ama uydurmayı günlere yayar.
 */
export const LIMITS: Record<string, { step: number; day: number; max: number }> = {
  miner: { step: 64, day: 300, max: 1_000_000 },
  explorer: { step: 20, day: 150, max: 100_000 },
  warrior: { step: 300, day: 3_000, max: 10_000_000 },
  dragon: { step: 1, day: 1, max: 10_000 },
  nether: { step: 10, day: 40, max: 1_000_000 },
  crowd: { step: 200, day: 200, max: 200 },
  night: { step: 1, day: 1, max: 100_000 },
};

/** Hesabın iki kupa raporu arasındaki en kısa süre (oyun 5 dakikada bir kaydeder). */
export const REPORT_GAP_MS = 4 * 60_000;

const reportGapKey = (account: string) => `emrep:${account}`;
const dayGainKey = (account: string, day: string) => `emday:${account}:${day}`;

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

/**
 * Değerleri sınırlar içinde yazar: her kupa en çok `step` ve günün kalan payı kadar artar, `max`'ı
 * geçmez. Gerçekten yazılan artış günün payından düşülür.
 */
async function put(d: Db, kv: KvLike, account: string, world: string, stats: Record<string, number>, now: number) {
  const ids = Object.keys(stats);
  if (!ids.length) return;
  const rows = await d.query<{ trophy: string; value: string | number }>(
    "select trophy, value from emblem_progress where account_id = $1::uuid and world = $2 and trophy = any($3::text[])",
    [account, world, ids],
  );
  const cur = new Map(rows.map((r) => [r.trophy, Number(r.value)]));
  const key = dayGainKey(account, dayOf(now));
  const gained = (await kv.get<Record<string, number>>(key)) ?? {};
  const write: [string, number][] = [];
  for (const id of ids) {
    const l = LIMITS[id];
    const was = cur.get(id) ?? 0;
    const room = Math.max(0, Math.min(l.step, l.day - (gained[id] ?? 0)));
    const value = Math.min(stats[id], was + room, l.max);
    if (value <= was) continue;
    gained[id] = (gained[id] ?? 0) + (value - was);
    write.push([id, value]);
  }
  if (!write.length) return;
  await d.query(
    `insert into emblem_progress as p (account_id, trophy, world, value)
     select $1::uuid, s.trophy, $2, s.value from unnest($3::text[], $4::bigint[]) as s(trophy, value)
     on conflict (account_id, trophy, world) do update set
       value = greatest(p.value, excluded.value),
       updated_at = case when excluded.value > p.value then now() else p.updated_at end`,
    [account, world, write.map((w) => w[0]), write.map((w) => w[1])],
  );
  await kv.set(key, gained, { ex: 2 * 86_400 });
}

export type ReportResult = "ok" | "bad_request";

type KvLike = Parameters<typeof reportPlay>[1] & { del?(key: string): Promise<unknown> };

/** Redis (doğrulama, günlük pay, rapor aralığı, oynama süresi) ve saat. */
export interface ReportDeps {
  kv: KvLike;
  now: number;
}

/**
 * `emblems.report {world, code?, players: [{self?|device?, stats?, play?}], host?: {guests?, crowd?, night?}}`.
 * `self` raporlayan cihazın oyuncusu; `device` davetle gelenin cihazı. `host` dünyanın sahibine yazılır.
 * `play`: son rapordan beri etkin dakika; `code` dünyanın davet kodu (misafirin kendi cihazıyla
 * karşılaştırılır, `credits.ts` `reportPlay`).
 */
export async function report(d: Db, me: string, device: string, body: Record<string, unknown>, deps: ReportDeps): Promise<ReportResult> {
  const { kv, now } = deps;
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
  // Davet kodu: misafirin kendi cihazı bu dünyada olduğunu söylemeli (`presence.*` `play`).
  const code = normalizeCode(typeof body.code === "string" ? body.code : null);
  const others = [...new Set([...owners.values()].filter((a) => a !== me))];
  const playing = code ? await Promise.all(others.map((a) => kv.get<string>(playingKey(a)))) : [];
  const verified = new Set(others.filter((_, i) => playing[i] === code));
  const trusted = (account: string | undefined): account is string => !!account && (account === me || verified.has(account));

  // Aynı hesap iki kez gelirse (iki cihaz) dünyadaki en büyük değer yazılır.
  const per = new Map<string, Record<string, number>>();
  const minutes: { account: string; minutes: number }[] = [];
  for (const p of players as { self?: unknown; device?: unknown; stats?: unknown; play?: unknown }[]) {
    const account = p?.self === true ? me : typeof p?.device === "string" ? owners.get(p.device) : undefined;
    if (account && typeof p?.play === "number" && Number.isFinite(p.play) && p.play > 0) minutes.push({ account, minutes: p.play });
    const stats = cleanStats(p?.stats, GAME_TROPHIES);
    if (!trusted(account) || !stats) continue;
    const cur = per.get(account) ?? {};
    for (const [k, v] of Object.entries(stats)) cur[k] = Math.max(cur[k] ?? 0, v);
    per.set(account, cur);
  }
  // Oynama süresinin kendi doğrulaması var (`reportPlay`): rapor aralığından etkilenmez.
  if (code && minutes.length) await reportPlay(d, kv, me, world, code, minutes, now);

  // Kupa değerleri: hesap başına en sık `REPORT_GAP_MS`'de bir.
  const last = await kv.get<number>(reportGapKey(me));
  if (typeof last === "number" && now - last < REPORT_GAP_MS && last <= now) return "ok";
  await kv.set(reportGapKey(me), now, { ex: Math.ceil(REPORT_GAP_MS / 1000) });

  for (const [account, stats] of per) await put(d, kv, account, world, stats, now);

  const host = body.host as { guests?: unknown; crowd?: unknown; night?: unknown } | undefined;
  if (host && typeof host === "object") {
    const own = cleanStats({ crowd: host.crowd, night: host.night }, ["crowd", "night"]);
    // "Dolu ev": aynı anda en çok ev sahibi + doğrulanmış misafirler kadar kişi.
    if (own?.crowd !== undefined) own.crowd = Math.min(own.crowd, 1 + verified.size);
    if (own) await put(d, kv, me, world, own, now);
    if (Array.isArray(host.guests)) {
      const keys = host.guests.filter((k): k is string => typeof k === "string" && DEVICE.test(k)).slice(0, MAX_REPORT_PLAYERS);
      // Ev sahibi kupası: yalnız bu dünyada olduğu doğrulanan misafirler sayılır.
      const rows = keys.length
        ? await d.query<{ account_id: string }>("select account_id from devices where key = any($1::text[])", [keys])
        : [];
      const guests = [...new Set(rows.map((r) => r.account_id))].filter((a) => verified.has(a));
      if (guests.length) {
        await d.query(
          `insert into emblem_hosted (host_id, guest_id)
           select $1::uuid, g from unnest($2::uuid[]) as g where g <> $1::uuid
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

/** Kuşun rozetini verir; ilk kez alındıysa `true`. 100 CC'yi uzlaştırma bir kez yazar. */
export async function takeBird(d: Db, me: string): Promise<boolean> {
  const rows = await d.query<{ special: string }>(
    "insert into emblem_specials (account_id, special) values ($1::uuid, $2) on conflict do nothing returning special",
    [me, BIRD_BADGE],
  );
  return rows.length > 0;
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
