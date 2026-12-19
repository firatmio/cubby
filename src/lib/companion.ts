/**
 * Oyun içi Cubby: oyundaki eşlikçi mod (`companion/`) yalnız gösterir; ne göstereceğini burada
 * hazırlarız. Cubby'nin açtığı bir oyun oturumu varken mağazalardaki arkadaş, kupa, kozmetik ve dünya
 * bilgisi tek bir görünüme (`companion_publish`) çevrilir; görseller PNG olarak bırakılır
 * (`companion_asset*`). Oyunda gösterilecek bildirimler `companion_event` ile gider.
 *
 * Görünümün biçimi modun beklediğiyle aynı (v1); değişirse `companion/…/ui/View.java` ve ekranlar da
 * güncellenir.
 */
import { getT, useLang, type Lang } from "../i18n";
import { useAppStore } from "../store/appStore";
import { useCatalog } from "../store/catalogStore";
import { useCredits } from "../store/creditsStore";
import { useEmblems, type TierUp } from "../store/emblemsStore";
import { useFriends } from "../store/friendsStore";
import { useProfile } from "../store/profileStore";
import { presetUrl } from "../ui/Avatar";
import { presenceLine } from "../screens/friends/friendsLib";
import { COSMETICS, type ColorDef, type Equipped, type FrameDef } from "../../web/lib/cosmetics-data";
import { cosmeticOf, frameSvg } from "../../web/lib/cosmetics";
import { TIERS, TROPHIES } from "../../web/lib/emblems-data";
import { tierOf, tiersAll, tiersGot, trophyArt } from "../../web/lib/emblems";
import { artUrl } from "./cosmeticArt";
import { creditLabel } from "./credits";
import { LOADER_LABELS } from "./format";
import { formatCode } from "./inviteCode";
import { api, type CompanionState, type CreditRow, type CreditsView, type Friend, type FriendsFresh, type JoinedView } from "./api";
import { DAILY } from "../../web/lib/credits-data";
import { listen } from "./events";

/** Modun anladığı olaylar. */
type Toast = { type: "toast"; title: string; body?: string; icon?: string; color?: string };
type Notice = { type: "notice"; text: string };

let state: CompanionState | null = null;
let joined: JoinedView[] = [];
/** Bu oturumda bırakılan görseller (yeniden gönderilmez). */
const sent = new Set<string>();
/** Hazırlanmakta olan görseller (aynısı iki kez çizilmesin). */
const pending = new Map<string, Promise<boolean>>();
/** Arkadaşların önceki varlığı: "çevrimiçi oldu" bildirimi için. */
let lastOnline: Set<string> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

// ---- Görseller ----

/** Anahtar modun kabul ettiği karakterlerle (küçük harf, rakam, `._-`, en çok 80). */
function key(...parts: (string | number)[]): string {
  return parts
    .join(".")
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, "-")
    .slice(0, 80);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    // İndirilmiş kozmetik görseli media protokolünden gelir: tuvalden PNG alınabilsin diye CORS ile.
    if (/^(https?:\/\/media\.localhost|media:)/.test(src)) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`görsel yüklenemedi: ${src.slice(0, 60)}`));
    img.src = src;
  });
}

/** Görseli `w` genişliğinde (oran korunur) PNG'ye çevirir; base64 döner. */
async function toPng(src: string, w: number, smooth = true): Promise<string> {
  const img = await loadImage(src);
  const h = Math.max(1, Math.round((w * (img.naturalHeight || w)) / (img.naturalWidth || w)));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas yok");
  ctx.imageSmoothingEnabled = smooth;
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL("image/png").slice("data:image/png;base64,".length);
}

/** SVG metni (ya da `<img src>`) → görsel adresi. */
function svgSource(svg: string): string {
  const img = /^<img[^>]*\ssrc="([^"]+)"/.exec(svg);
  if (img) return img[1].replace(/&amp;/g, "&");
  const withNs = svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(withNs)}`;
}

/** Görseli bir kez hazırlayıp bırakır; olmazsa sonraki yayında yeniden denenir. */
function ensure(k: string, make: () => Promise<void>): Promise<boolean> {
  if (sent.has(k)) return Promise.resolve(true);
  const running = pending.get(k);
  if (running) return running;
  const p = make()
    .then(() => {
      sent.add(k);
      return true;
    })
    .catch((e) => {
      console.warn("companion görseli", k, e);
      return false;
    })
    .finally(() => pending.delete(k));
  pending.set(k, p);
  return p;
}

const svgAsset = (k: string, svg: string, w: number) =>
  ensure(k, async () => api.companionAsset(k, await toPng(svgSource(svg), w)));

/**
 * Bir kişinin skin'i: hazır kafalar uygulamanın içinden, yüklenen skin'ler Cubby'nin Rust tarafıyla
 * indirilir. Oyun yüzü skin'den kendisi keser.
 */
function skinAsset(avatar: string, id: string | null, version: number | null): string {
  const preset = /^preset:(\d)$/.exec(avatar) ?? /\/heads\/preset-(\d+)\.png$/.exec(avatar);
  if (preset) {
    const k = key("skin", "preset", preset[1]);
    void ensure(k, async () => api.companionAsset(k, await toPng(presetUrl(Number(preset[1])), 64, false)));
    return k;
  }
  const src = avatar === "skin" && id ? `/avatar/${id}/${version ?? 0}` : avatar;
  const k = key("skin", src.replace(/^https?:\/\//, ""));
  void ensure(k, () => api.companionAssetSkin(k, src));
  return k;
}

function frameAsset(equipped: Equipped | undefined): string | undefined {
  const def = cosmeticOf(equipped?.frame) as FrameDef | undefined;
  if (!def || def.slot !== "frame") return undefined;
  const k = key(def.id);
  void svgAsset(k, frameSvg(def, `c${def.id.replace(/[^a-z0-9]/gi, "")}`), 96);
  return k;
}

/** Mağazadaki skin ya da pelerin PNG'si (uygulamanın içinden, ölçeklenmeden). */
function artAsset(art: string): string | undefined {
  const url = artUrl(art);
  if (!url) return undefined;
  const k = key("art", art);
  void ensure(k, async () => api.companionAsset(k, await toPng(url, 64, false)));
  return k;
}

/** Bir kişinin giydiği Cubby skin'i ve pelerini (ikisi de yoksa null). */
function lookOf(equipped: Equipped | undefined) {
  const skin = cosmeticOf(equipped?.skin);
  const cape = cosmeticOf(equipped?.cape);
  const s = skin?.slot === "skin" ? skin : undefined;
  const c = cape?.slot === "cape" ? cape : undefined;
  if (!s && !c) return null;
  return { skin: s && artAsset(s.art), cape: c && artAsset(c.art), slim: s?.model === "slim" };
}

/** İsim renginin oyundaki karşılığı (geçişse ilk renk). */
function nameColor(equipped: Equipped | undefined): string | undefined {
  const def = cosmeticOf(equipped?.color) as ColorDef | undefined;
  return def && def.slot === "color" ? def.colors[0] : undefined;
}

/** İsim rengi kozmetiğinin bütün renkleri (geçişse sırayla). */
function nameColors(equipped: Equipped | undefined): string[] {
  const def = cosmeticOf(equipped?.color) as ColorDef | undefined;
  return def && def.slot === "color" ? def.colors : [];
}

/** Oyundaki ad etiketi ve Tab için renk, unvan ve (Tab'daki kafa için) çerçeve; hiçbiri yoksa null. */
function plateOf(equipped: Equipped | undefined, lang: Lang) {
  const colors = nameColors(equipped);
  const title = titleName(equipped, lang);
  const frame = frameAsset(equipped);
  return colors.length > 0 || title || frame ? { colors, title, frame } : null;
}

function titleName(equipped: Equipped | undefined, lang: Lang): string | undefined {
  const def = cosmeticOf(equipped?.title);
  return def && def.slot === "title" ? def.name[lang] : undefined;
}

/** Renk kozmetiğinin simgesi: rengin (ya da geçişin) karesi. */
function swatchAsset(def: ColorDef): string {
  const k = key("swatch", def.id);
  const stops = def.colors.map((c, i) => `<stop offset="${def.colors.length > 1 ? i / (def.colors.length - 1) : 0}" stop-color="${c}"/>`).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64"><defs><linearGradient id="g">${stops}</linearGradient></defs><rect x="6" y="6" width="52" height="52" fill="url(#g)" stroke="#000" stroke-width="4"/></svg>`;
  void svgAsset(k, svg, 64);
  return k;
}

function trophyAsset(id: string, tier: number): string {
  const t = TROPHIES.find((x) => x.id === id);
  const k = key("trophy", id, tier);
  // 108 = 36 piksellik ızgaranın tam 3 katı: pikseller oyunda eşit boyda kalır.
  if (t) void svgAsset(k, trophyArt(t, tier), 108);
  return k;
}

// ---- Görünüm ----

const num = (n: number, lang: Lang) => n.toLocaleString(lang === "tr" ? "tr-TR" : "en-US");

interface WorldInfo {
  name: string;
  meta: string;
  cover?: string;
  code?: string;
  /** Dünyadaki oyuncuların Minecraft adları (kendi dünyan açıkken bilinir). */
  players: string[] | null;
}

function worldInfo(s: CompanionState): WorldInfo | null {
  const w = s.world;
  if (!w) return null;
  if (w.kind === "own") {
    const app = useAppStore.getState();
    const inst = app.instances.find((i) => i.id === w.id);
    if (!inst) return { name: w.name, meta: "", players: null };
    let cover: string | undefined;
    if (inst.cover) {
      cover = key("cover", "own", inst.id, inst.cover.version);
      const k = cover;
      void ensure(k, () => api.companionAssetCover(k, "own", inst.id));
    }
    const code = inst.shortInvite?.code;
    return {
      name: inst.name,
      meta: `${LOADER_LABELS[inst.loader]} ${inst.mcVersion}`,
      cover,
      code: code ? formatCode(code) : undefined,
      players: app.servers[inst.id]?.players ?? [],
    };
  }
  const j = joined.find((x) => x.world.id === w.id)?.world;
  if (!j) return { name: w.name, meta: "", players: null };
  let cover: string | undefined;
  if (j.cover) {
    cover = key("cover", "joined", j.id, j.cover.version);
    const k = cover;
    void ensure(k, () => api.companionAssetCover(k, "joined", j.id));
  }
  return {
    name: j.name,
    meta: `${LOADER_LABELS[j.loader]} ${j.mcVersion}`,
    cover,
    code: j.code ?? undefined,
    players: null,
  };
}

/** Arkadaş bu dünyada mı: oyuncu listesinde Minecraft adı var ya da aynı davet koduyla oynuyor. */
function isHere(f: Friend, w: WorldInfo): boolean {
  const p = f.presence;
  if (!p) return false;
  if (p.player && w.players?.some((n) => n.toLowerCase() === p.player?.toLowerCase())) return true;
  const code = p.world?.code;
  return !!code && !!w.code && formatCode(code) === w.code && (p.state === "playing" || p.state === "hosting");
}

function build(s: CompanionState): unknown {
  const lang = useLang.getState().lang;
  const t = getT();
  const tc = t.companion;
  const account = useProfile.getState().state?.account ?? null;
  const friendsView = useFriends.getState().view;
  const emblems = useEmblems.getState().view;
  const credits = useCredits.getState().view;
  const world = worldInfo(s);
  const own = s.world?.kind === "own";

  const me = account && {
    name: account.displayName || account.handle,
    title: titleName(account.equipped, lang) ?? `@${account.handle}`,
    avatar: skinAsset(account.avatar, account.id, account.avatarVersion),
    frame: frameAsset(account.equipped),
    color: nameColor(account.equipped),
    cc: credits ? num(credits.balance, lang) : "",
  };

  // Arkadaşlar: bu dünyada olanlar, çevrimiçiler, çevrimdışılar.
  const friends = friendsView?.friends ?? [];
  const here = world ? friends.filter((f) => isHere(f, world)) : [];
  const online = friends.filter((f) => f.presence && !here.includes(f));
  const offline = friends.filter((f) => !f.presence).slice(0, 30);
  const row = (f: Friend, dot: "play" | "on" | "off") => ({
    id: f.id,
    name: f.name || `@${f.handle}`,
    color: nameColor(f.equipped),
    title: titleName(f.equipped, lang),
    avatar: skinAsset(f.avatar, null, null),
    frame: frameAsset(f.equipped),
    status: presenceLine(f),
    dot,
    // Davet oyunda gönderilince mod kendisi "gönderildi" yazar.
    invite: own && dot === "on" ? "can" : undefined,
  });
  const sections = [
    { title: tc.inThisWorld, rows: here.map((f) => row(f, "play")) },
    { title: tc.online, rows: online.map((f) => row(f, "on")) },
    { title: tc.offline, rows: offline.map((f) => row(f, "off")) },
  ].filter((x) => x.rows.length > 0);
  const badge = friendsView?.account
    ? friendsView.incoming.length + friendsView.invites.filter((i) => !useFriends.getState().seenInvites.includes(i.id)).length
    : 0;

  // Kupalar: kazanılanlar önce (derecesi yüksek olan üstte), sonra kilitliler.
  const state = emblems ? { progress: emblems.progress, specials: emblems.specials, shelf: emblems.shelf } : null;
  const trophies = state
    ? TROPHIES.map((tr) => {
        const value = state.progress[tr.id] ?? 0;
        const tier = tierOf(tr, value);
        const next = tier + 1 < tr.steps.length ? tr.steps[tier + 1] : null;
        const shown = Math.max(tier, 0);
        return {
          sort: tier,
          name: tr.name[lang],
          tier: tier >= 0 ? TIERS[tier].name[lang] : tc.locked,
          detail: next !== null ? tc.progress(value, next, tr.unit[lang]) : tc.top,
          icon: trophyAsset(tr.id, shown),
          progress: next !== null ? Math.min(1, value / next) : 1,
          color: TIERS[shown].metal[1],
        };
      })
        .sort((a, b) => b.sort - a.sort)
        .map(({ sort: _sort, ...rest }) => rest)
    : [];

  // Kozmetikler: yuva yuva, sahip olunanlar ve fiyatları.
  const owned = new Set(credits?.owned ?? []);
  const equipped = credits?.equipped ?? account?.equipped ?? {};
  const slots = (["frame", "color", "title"] as const).map((slot) => ({
    slot,
    title: tc.slots[slot],
    items: COSMETICS.filter((c) => c.slot === slot).map((c) => ({
      id: c.id,
      name: c.name[lang],
      icon: c.slot === "frame" ? frameAsset({ frame: c.id }) : c.slot === "color" ? swatchAsset(c) : undefined,
      owned: owned.has(c.id) || c.price === 0,
      price: !owned.has(c.id) && c.price > 0 ? `${num(c.price, lang)} CC` : undefined,
      equipped: equipped[slot] === c.id,
    })),
  }));

  // Oyundaki skin ve pelerinler: sen ve bu dünyadaki arkadaşların (Minecraft adlarıyla).
  const skins: unknown[] = [];
  const mine = lookOf(equipped);
  if (mine) skins.push({ self: true, ...mine });
  for (const f of here) {
    const look = f.presence?.player ? lookOf(f.equipped) : null;
    if (look) skins.push({ player: f.presence!.player, ...look });
  }

  // Ad etiketi ve Tab: aynı kişiler, isim rengi ve unvanla.
  const names: unknown[] = [];
  const myPlate = plateOf(equipped, lang);
  if (myPlate) names.push({ self: true, ...myPlate });
  // Arkadaşlar renksiz/unvansız da listede: oyuncu listesi onları işaretler.
  for (const f of here) {
    const player = f.presence?.player;
    if (player) names.push({ player, friend: true, colors: [], ...plateOf(f.equipped, lang) });
  }

  const herePlayers = world?.players?.length ?? null;
  return {
    v: 1,
    account: !!account,
    me,
    world: world && {
      name: world.name,
      meta: world.meta,
      cover: world.cover,
      faces: here.slice(0, 4).map((f) => skinAsset(f.avatar, null, null)),
      // Duraklat menüsünün dünya kartı: bu dünyadaki arkadaşlar (en çok 4, fazlası sayıyla).
      online: here.slice(0, 4).map((f) => ({ name: f.name || `@${f.handle}`, avatar: skinAsset(f.avatar, null, null), color: nameColor(f.equipped), frame: frameAsset(f.equipped) })),
      more: Math.max(0, here.length - 4),
      here: tc.here(here.map((f) => f.name || f.handle)),
      players: herePlayers !== null ? tc.players(herePlayers, here.length) : "",
      code: world.code,
      joined: !own,
    },
    today: credits && todayOf(credits, lang),
    friends: { badge, sections },
    trophies: { summary: state ? tc.tiers(tiersGot(state), tiersAll) : "", items: trophies },
    cosmetics: { slots },
    skins,
    names,
  };
}

/** Duraklat menüsünün "Bugün" bölümü: arkadaşla oynanan dakika ve günlük görev. */
function todayOf(c: CreditsView, lang: Lang) {
  const tc = getT().companion;
  const q = c.quests.find((x) => x.scope === "daily");
  return {
    line: tc.today(c.today.minutes, c.today.cc),
    quest: q && {
      name: DAILY.id === q.id ? DAILY.name[lang] : q.id,
      progress: q.goal > 0 ? Math.min(1, q.progress / q.goal) : 1,
      label: tc.questLabel(Math.min(q.progress, q.goal), q.goal),
      cc: `+${q.cc} CC`,
      done: q.done,
    },
  };
}

// ---- Yayın ----

/** Görünümü (biraz bekleyip, art arda değişiklikleri birleştirerek) yeniden gönderir. */
function schedule() {
  if (!state?.world) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    if (!state?.world) return;
    try {
      void api.companionPublish(build(state)).catch(console.error);
      // Görseller arkada hazırlanır; bitince görünüm yeniden gider ki mod yenilerini alsın.
      if (pending.size) void Promise.all(pending.values()).then(() => schedule());
    } catch (e) {
      console.error("companion görünümü", e);
    }
  }, 400);
}

function event(e: Toast | Notice) {
  if (!state?.active) return;
  void api.companionEvent(e).catch(console.error);
}

/** Kupa derecesi arttı (`emblems://changed`). */
export function companionTierUps(ups: TierUp[]) {
  const lang = useLang.getState().lang;
  const t = getT().achievements;
  for (const u of ups) {
    const tr = TROPHIES.find((x) => x.id === u.trophy);
    if (!tr) continue;
    event({
      type: "toast",
      title: t.toast(tr.name[lang], TIERS[u.tier].name[lang]),
      icon: trophyAsset(tr.id, u.tier),
      color: TIERS[u.tier].metal[1],
    });
  }
}

/** CC kazanıldı. */
export function companionCredits(rows: CreditRow[]) {
  const lang = useLang.getState().lang;
  const t = getT().credits;
  for (const r of rows) {
    if (r.reason === "grant") event({ type: "notice", text: t.got(creditLabel(r, lang)) });
    else if (r.amount > 0) event({ type: "notice", text: t.toast(r.amount, creditLabel(r, lang)) });
  }
}

/** Yeni arkadaşlık isteği ya da davet. */
export function companionFriendsNew(f: FriendsFresh) {
  const t = getT().friends;
  for (const r of f.requests) event({ type: "toast", title: t.toastRequest(r.name || `@${r.handle}`) });
  for (const i of f.invites) event({ type: "toast", title: t.toastInvite(i.from.name || `@${i.from.handle}`, i.world) });
}

/** Arkadaş çevrimiçi oldu. İlk listede herkes "yeni" sayılmaz. */
function watchOnline() {
  const friends = useFriends.getState().view?.friends;
  if (!friends) return;
  const now = new Set(friends.filter((f) => f.presence).map((f) => f.id));
  if (lastOnline) {
    for (const f of friends) {
      if (now.has(f.id) && !lastOnline.has(f.id)) event({ type: "notice", text: getT().companion.cameOnline(f.name || f.handle) });
    }
  }
  lastOnline = now;
}

/** Oyun Cubby'yi açmak istedi (`companion://open`): ilgili sayfa. */
function open(tab: string | null) {
  const app = useAppStore.getState();
  switch (tab) {
    case "friends":
      app.setPage("friends");
      break;
    case "trophies":
      app.setPage("achievements");
      break;
    case "cosmetics":
      app.setPage("profile");
      break;
    case "worlds":
      app.setPage("play");
      break;
  }
}

/** Uygulama açılırken bir kez: oturumu izler, mağazalar değişince görünümü yeniler. */
export function startCompanion(): () => void {
  const subs: (() => void)[] = [];
  const refreshJoined = () =>
    api
      .listJoined()
      .then((list) => {
        joined = list ?? [];
        schedule();
      })
      .catch(console.error);
  const onState = (s: CompanionState | null) => {
    const before = state?.world?.id;
    state = s;
    // Kupa ve CC, sayfaları açılmadan da gerekir.
    if (s?.world) {
      if (useEmblems.getState().view === undefined) void useEmblems.getState().load();
      if (useCredits.getState().view === undefined) void useCredits.getState().load();
    }
    if (s?.world && s.world.kind === "joined" && s.world.id !== before) void refreshJoined();
    schedule();
  };
  void api.companionState().then(onState).catch(console.error);
  const unlisten = Promise.all([
    listen<CompanionState>("companion://state", ({ payload }) => onState(payload)),
    listen<{ tab: string | null }>("companion://open", ({ payload }) => open(payload?.tab ?? null)),
  ]);
  subs.push(
    useAppStore.subscribe((s, p) => {
      if (s.instances !== p.instances || s.servers !== p.servers) schedule();
    }),
    useFriends.subscribe((s, p) => {
      if (s.view !== p.view) {
        watchOnline();
        schedule();
      }
    }),
    useEmblems.subscribe((s, p) => s.view !== p.view && schedule()),
    useCredits.subscribe((s, p) => s.view !== p.view && schedule()),
    useProfile.subscribe((s, p) => s.state !== p.state && schedule()),
    useLang.subscribe(() => schedule()),
    useCatalog.subscribe(() => schedule()),
  );
  return () => {
    subs.forEach((u) => u());
    void unlisten.then((us) => us.forEach((u) => u()));
    if (timer) clearTimeout(timer);
  };
}
