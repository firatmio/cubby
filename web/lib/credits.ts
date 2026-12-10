/**
 * Cubby Kredisi (CC) defteri: kazanç, görevler, alım ve giyme. Tutarlar `credits-data.ts`, eşyalar
 * `cosmetics-data.ts`'te.
 *
 * Kazancın çoğu ayrıca "alınmaz": `reconcile` hak edilenleri hesaplar ve eksikleri yazar; defterde
 * (hesap, neden, ref) tekil olduğu için kaç kez çağrılırsa çağrılsın aynı ödül bir kez yazılır.
 * Bakiye `accounts.credits` (tetikleyiciyle defterin toplamı, eksiye düşemez).
 */

import { COSMETICS, cosmeticById, type Equipped, type Slot } from "./cosmetics-data.js";
import { SLOTS, cleanEquipped, freeOwned, meets, onSale } from "./cosmetics.js";
import {
  DAILY,
  PLAY_DAY_CAP,
  PLAY_MINUTES_PER_CC,
  SPECIAL_CC,
  TIER_CC,
  activeEvents,
  dayOf,
  weekDays,
  weekOf,
  weeklyQuests,
  type QuestDef,
} from "./credits-data.js";
import type { Db } from "./db.js";
import { tierOf, type EmblemState } from "./emblems.js";
import { TROPHIES } from "./emblems-data.js";

export interface QuestView {
  id: string;
  scope: "daily" | "weekly";
  goal: number;
  cc: number;
  progress: number;
  done: boolean;
}

export interface LedgerRow {
  id: number;
  amount: number;
  reason: string;
  ref: string;
  /** Unix ms. */
  at: number;
}

export interface EventView {
  id: string;
  /** Son gün (Türkiye saatiyle, dahil). */
  to: string;
  quest: { goal: number; progress: number; reward: string; done: boolean } | null;
}

export interface CreditState {
  balance: number;
  /** Sahip olunan eşyalar: alınanlar ve koşulu sağlanan bedava olanlar. */
  owned: string[];
  equipped: Equipped;
  /** Bugün arkadaşla doğrulanmış etkin dakika ve ondan gelen CC. */
  today: { minutes: number; cc: number };
  week: string;
  quests: QuestView[];
  /** Son hareketler (yeniden eskiye); uygulama yeni kazançları bundan bildirir. Hediye eşyalar
   * (`grant`, tutarı 0) da burada. */
  recent: LedgerRow[];
  /** Süren etkinlikler ve görevleri. */
  events: EventView[];
  /** Sunucunun saati (ms): süreli satışlar ve etkinlikler buna göre (cihazın saati yanlış olabilir). */
  now: number;
}

/** Türkiye saatiyle günün başlangıcı (ms). */
const dayStart = (day: string) => Date.parse(`${day}T00:00:00+03:00`);

/** Görevlerin ilerlemesi: [başlangıç, bitiş] günleri arasında. */
async function progressOf(d: Db, me: string, from: string, to: string): Promise<Record<QuestDef["kind"], number>> {
  const [row] = await d.query<{ minutes: number; days: number; partners: number; hosted: number; tiers: number }>(
    `select
       (select coalesce(sum(minutes), 0)::int from play_days where account_id = $1::uuid and day between $2::date and $3::date) as minutes,
       (select count(*)::int from play_days where account_id = $1::uuid and day between $2::date and $3::date and minutes > 0) as days,
       (select count(distinct partner_id)::int from play_partners where account_id = $1::uuid and day between $2::date and $3::date) as partners,
       (select count(distinct partner_id)::int from play_partners where account_id = $1::uuid and day between $2::date and $3::date and host) as hosted,
       (select count(*)::int from credit_ledger where account_id = $1::uuid and reason = 'tier'
          and created_at >= to_timestamp($4::float8 / 1000) and created_at < to_timestamp($5::float8 / 1000)) as tiers`,
    [me, from, to, dayStart(from), dayStart(to) + 86_400_000],
  );
  return row ?? { minutes: 0, days: 0, partners: 0, hosted: 0, tiers: 0 };
}

/** Bugünün ve bu haftanın görevleri, ilerlemeleriyle. */
export async function questsOf(d: Db, me: string, now: number): Promise<{ week: string; quests: QuestView[] }> {
  const today = dayOf(now);
  const [from, to] = weekDays(now);
  const week = weekOf(now);
  const [daily, weekly] = await Promise.all([progressOf(d, me, today, today), progressOf(d, me, from, to)]);
  const view = (q: QuestDef, scope: QuestView["scope"], p: Record<QuestDef["kind"], number>): QuestView => ({
    id: q.id,
    scope,
    goal: q.goal,
    cc: q.cc,
    progress: Math.min(q.goal, p[q.kind]),
    done: p[q.kind] >= q.goal,
  });
  return { week, quests: [view(DAILY, "daily", daily), ...weeklyQuests(week).map((q) => view(q, "weekly", weekly))] };
}

/** Süren etkinliklerin görev ilerlemesi (etkinliğin ilk gününden bugüne). */
export async function eventsOf(d: Db, me: string, now: number): Promise<EventView[]> {
  const today = dayOf(now);
  return Promise.all(
    activeEvents(now).map(async (e): Promise<EventView> => {
      if (!e.quest) return { id: e.id, to: e.to, quest: null };
      const p = await progressOf(d, me, e.from, today < e.to ? today : e.to);
      const n = p[e.quest.kind];
      return { id: e.id, to: e.to, quest: { goal: e.quest.goal, progress: Math.min(e.quest.goal, n), reward: e.quest.reward, done: n >= e.quest.goal } };
    }),
  );
}

/**
 * Hak edilen ödülleri yazar (kupa dereceleri, özel rozetler, tamamlanan görevler). Hesabın ilk
 * uzlaştırmasında eski dereceler geçmişe yazılır: "bu hafta derece atla" görevini doldurmaz ve
 * uygulama onları yeni kazanç diye bildirmez.
 */
export async function reconcile(d: Db, me: string, emblems: EmblemState, now: number): Promise<void> {
  const rows: [number, string, string][] = [];
  for (const t of TROPHIES) {
    const k = tierOf(t, emblems.progress[t.id] ?? 0);
    for (let i = 0; i <= k; i++) rows.push([TIER_CC[i], "tier", `${t.id}:${i}`]);
  }
  for (const s of emblems.specials) rows.push([SPECIAL_CC, "special", s]);
  if (rows.length) {
    await d.query(
      `insert into credit_ledger (account_id, amount, reason, ref, created_at)
       select $1::uuid, r.amount, r.reason, r.ref,
         case when exists (select 1 from credit_ledger where account_id = $1::uuid and reason in ('tier', 'special'))
           then now() else to_timestamp(0) end
       from unnest($2::int[], $3::text[], $4::text[]) as r(amount, reason, ref)
       on conflict (account_id, reason, ref) do nothing`,
      [me, rows.map((r) => r[0]), rows.map((r) => r[1]), rows.map((r) => r[2])],
    );
  }
  // Etkinlik görevleri: ödül eşya (tutarı 0) bir kez; etkinlik bitince artık verilmez.
  const won = (await eventsOf(d, me, now)).flatMap((e) => (e.quest?.done ? [e.quest.reward] : []));
  if (won.length) {
    await d.query(
      `insert into credit_ledger (account_id, amount, reason, ref)
       select $1::uuid, 0, 'grant', x from unnest($2::text[]) as x
       on conflict (account_id, reason, ref) do nothing`,
      [me, won],
    );
  }
  // Görevler: derece kazançları yazıldıktan sonra ("derece atla" onları sayar).
  const { week, quests } = await questsOf(d, me, now);
  const done = quests.filter((q) => q.done);
  if (done.length) {
    const today = dayOf(now);
    await d.query(
      `insert into credit_ledger (account_id, amount, reason, ref)
       select $1::uuid, q.amount, 'quest', q.ref from unnest($2::int[], $3::text[]) as q(amount, ref)
       on conflict (account_id, reason, ref) do nothing`,
      [me, done.map((q) => q.cc), done.map((q) => (q.scope === "daily" ? `${today}:${q.id}` : `${week}:${q.id}`))],
    );
  }
}

/** Alınan ve hediye edilen (etkinlik ödülü) eşyalar. */
async function bought(d: Db, me: string): Promise<string[]> {
  const rows = await d.query<{ ref: string }>(
    "select ref from credit_ledger where account_id = $1::uuid and reason in ('buy', 'grant')",
    [me],
  );
  return rows.map((r) => r.ref);
}

export async function creditState(d: Db, me: string, emblems: EmblemState, now: number): Promise<CreditState> {
  const today = dayOf(now);
  const [acc, owned, recent, play, q, events] = await Promise.all([
    d.query<{ credits: number; equipped: unknown }>("select credits, equipped from accounts where id = $1::uuid", [me]),
    bought(d, me),
    d.query<{ id: string | number; amount: number; reason: string; ref: string; at: number }>(
      `select id, amount, reason, ref, extract(epoch from created_at)::float8 * 1000 as at
       from credit_ledger where account_id = $1::uuid and (amount <> 0 or reason = 'grant') order by id desc limit 20`,
      [me],
    ),
    d.query<{ minutes: number }>("select minutes from play_days where account_id = $1::uuid and day = $2::date", [me, today]),
    questsOf(d, me, now),
    eventsOf(d, me, now),
  ]);
  const minutes = play[0]?.minutes ?? 0;
  const all = new Set([...owned, ...freeOwned(emblems)]);
  return {
    balance: acc[0]?.credits ?? 0,
    owned: COSMETICS.filter((c) => all.has(c.id)).map((c) => c.id),
    equipped: cleanEquipped(acc[0]?.equipped),
    today: { minutes, cc: Math.min(PLAY_DAY_CAP, Math.floor(minutes / PLAY_MINUTES_PER_CC)) },
    week: q.week,
    quests: q.quests,
    recent: recent.map((r) => ({ id: Number(r.id), amount: r.amount, reason: r.reason, ref: r.ref, at: Math.floor(r.at) })),
    events,
    now,
  };
}

export type BuyResult = "ok" | "unknown" | "locked" | "owned" | "poor" | "closed";

/**
 * Eşyayı alır: koşul, sahiplik ve bakiye denetlenir. Bakiye satırı kilitlenir; iki alım yarışırsa
 * ikincisi ilkinin bitmesini bekler ve güncel bakiyeyle yeniden denetlenir. Aynı eşya iki kez yazılamaz.
 */
export async function buy(d: Db, me: string, id: unknown, emblems: EmblemState, now = Date.now()): Promise<BuyResult> {
  const def = typeof id === "string" ? cosmeticById(id) : undefined;
  if (!def) return "unknown";
  if (!meets(def.requires, emblems)) return "locked";
  // Etkinlik ödülü satılmaz, yalnız görevle gelir.
  if (def.price === 0 && def.event) return (await bought(d, me)).includes(def.id) ? "owned" : "locked";
  if (!onSale(def, now)) return (await bought(d, me)).includes(def.id) ? "owned" : "closed";
  if (def.price === 0) return "owned"; // bedava olanlar koşulu sağlayınca zaten sahip olunur
  try {
    const rows = await d.query<{ id: string }>(
      `with ok as (select id from accounts where id = $1::uuid and credits >= $2::int for update)
       insert into credit_ledger (account_id, amount, reason, ref)
       select $1::uuid, -$2::int, 'buy', $3 from ok
       on conflict (account_id, reason, ref) do nothing
       returning id`,
      [me, def.price, def.id],
    );
    if (rows.length) return "ok";
  } catch {
    // Yarışta bakiye eksiye düşecek olursa denetim satırı reddeder.
    return "poor";
  }
  return (await bought(d, me)).includes(def.id) ? "owned" : "poor";
}

/** Giyer ya da çıkarır (`null`): yalnız sahip olunan, yuvasına uyan eşya. */
export async function equip(d: Db, me: string, slot: unknown, id: unknown, emblems: EmblemState): Promise<Equipped | null> {
  if (typeof slot !== "string" || !SLOTS.includes(slot as Slot)) return null;
  if (id !== null) {
    const def = typeof id === "string" ? cosmeticById(id) : undefined;
    if (!def || def.slot !== slot) return null;
    const free = def.price === 0 && !def.event && meets(def.requires, emblems);
    if (!free && !(await bought(d, me)).includes(def.id)) return null;
  }
  const rows = await d.query<{ equipped: unknown }>(
    `update accounts set equipped = case when $3::text is null then equipped - $2::text
       else jsonb_set(equipped, array[$2::text], to_jsonb($3::text)) end
     where id = $1::uuid returning equipped`,
    [me, slot, id],
  );
  return rows[0] ? cleanEquipped(rows[0].equipped) : null;
}

/** Bir oyuncunun oynama payı: doğrulanmış etkin dakika, birlikte oynadıkları, ev sahibi miydi. */
export interface PlayShare {
  account: string;
  minutes: number;
  partners: string[];
  host: boolean;
}

/** Arkadaşla oynama süresini yazar ve günün CC'sini (sınırlı) günceller. */
export async function creditPlay(d: Db, shares: PlayShare[], now: number): Promise<void> {
  const day = dayOf(now);
  for (const s of shares) {
    if (s.minutes <= 0 || !s.partners.length) continue;
    await d.query(
      `with p as (
         insert into play_days as p (account_id, day, minutes) values ($1::uuid, $2::date, least($3::int, 1440))
         on conflict (account_id, day) do update set minutes = least(p.minutes + excluded.minutes, 1440)
         returning minutes
       ), w as (
         insert into play_partners as w (account_id, partner_id, day, host)
         select $1::uuid, x, $2::date, $5::boolean from unnest($4::uuid[]) as x where x <> $1::uuid
         on conflict (account_id, partner_id, day) do update set host = w.host or excluded.host
       )
       insert into credit_ledger as l (account_id, amount, reason, ref)
       select $1::uuid, least($6::int, p.minutes / $7::int), 'play', $2::text from p where p.minutes >= $7::int
       on conflict (account_id, reason, ref) do update set amount = excluded.amount
         where l.amount <> excluded.amount`,
      [s.account, day, s.minutes, s.partners, s.host, PLAY_DAY_CAP, PLAY_MINUTES_PER_CC],
    );
  }
}

/** Cihazın şu an içinde olduğu dünyanın kodu (yalnız sunucuda; arkadaşlara görünmez, "görünmez"de de). */
export const playingKey = (account: string) => `playing:${account}`;
/** Bir dünyanın son oynama raporunun zamanı (ms): dakikalar geçen süreyi aşamaz. */
export const playReportKey = (host: string, world: string) => `playrep:${host}:${world}`;
/** Önceki rapor yoksa ya da çok eskiyse tek raporda en çok bu kadar dakika. */
export const PLAY_REPORT_MAX = 15;

interface KvLike {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown, opts: { ex: number }): Promise<unknown>;
}

/**
 * Ev sahibinin raporundaki etkin dakikalar. Rapor ev sahibinin kendi imzası olduğu için tek başına
 * kanıt değil: misafirin dakikası ancak misafirin kendi cihazı da o an bu dünyanın kodunda olduğunu
 * söylüyorsa (`playingKey`) sayılır. Süre yalnız birlikte oynanırken yazılır (en az iki etkin oyuncu);
 * dakikalar son rapordan bu yana geçen süreyi aşamaz.
 */
export async function reportPlay(
  d: Db,
  kv: KvLike,
  host: string,
  world: string,
  code: string,
  entries: { account: string; minutes: number }[],
  now: number,
): Promise<void> {
  const last = await kv.get<number>(playReportKey(host, world));
  await kv.set(playReportKey(host, world), now, { ex: 60 * 60 });
  const elapsed = typeof last === "number" && last < now ? Math.ceil((now - last) / 60_000) : PLAY_REPORT_MAX;
  const cap = Math.min(elapsed, PLAY_REPORT_MAX);
  const minutes = new Map<string, number>();
  for (const e of entries) {
    const m = Math.min(cap, Math.max(0, Math.floor(e.minutes)));
    if (m > 0) minutes.set(e.account, Math.max(minutes.get(e.account) ?? 0, m));
  }
  const guests = [...minutes.keys()].filter((a) => a !== host);
  const codes = await Promise.all(guests.map((a) => kv.get<string>(playingKey(a))));
  const verified = guests.filter((_, i) => codes[i] === code);
  const together = [...(minutes.has(host) ? [host] : []), ...verified];
  if (together.length < 2) return;
  await creditPlay(
    d,
    together.map((a) => ({ account: a, minutes: minutes.get(a) ?? 0, partners: together.filter((x) => x !== a), host: a === host })),
    now,
  );
}
