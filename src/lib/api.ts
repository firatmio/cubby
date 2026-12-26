import { convertFileSrc, invoke as tauriInvoke } from "@tauri-apps/api/core";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";

/**
 * Geliştirirken uygulama düz tarayıcıda açıldıysa (Tauri yok) sahte verilerle çalış.
 * `import.meta.env.DEV` prod'da `false` olduğundan mock kodu pakete girmez.
 */
export const IS_MOCK = import.meta.env.DEV && !("__TAURI_INTERNALS__" in window);

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (import.meta.env.DEV && IS_MOCK) {
    const { mockInvoke } = await import("./mock");
    return (await mockInvoke(cmd, args)) as T;
  }
  try {
    return await tauriInvoke<T>(cmd, args);
  } catch (e) {
    // Oyuncuya hata gösteren komut: yalnız adı ve mesajı; argümanlar (ad, kod…) hiç alınmaz.
    if (cmd !== "report_ui") reportError(true, cmd, rawError(e));
    throw e;
  }
}

/** Hata raporu kuyruğuna yazar (izin yoksa Rust atar). Kendi hatası hiçbir şeyi bozmaz. */
export function reportError(command: boolean, place: string, message: string, trace?: string) {
  if (IS_MOCK) return;
  tauriInvoke("report_ui", { command, place, message, trace: trace ?? null }).catch(() => {});
}

// Rust tarafındaki serde tiplerinin aynası (camelCase).

export type LoaderKind = "vanilla" | "fabric" | "paper" | "neoforge" | "forge" | "quilt";

export interface Instance {
  id: string;
  name: string;
  loader: LoaderKind;
  mcVersion: string;
  loaderVersion: string | null;
  javaPath: string | null;
  javaMajor: number;
  ramMinMb: number;
  ramMaxMb: number;
  port: number;
  createdAt: number;
  cover: Cover | null;
  /** İnternetten katılım açık mı */
  internet: boolean;
  inviteToken: string | null;
  /** Davet sunucusundaki kısa kod (tiresiz); davet paneli ilk açılınca alınır. */
  shortInvite?: { code: string } | null;
  /** Ortak dünya: grubun dünyası, en güncel hâline sahip arkadaş açabilir. */
  shared?: { code: string; role: "owner" | "member" } | null;
  /** Sahibin Cubby profilinde (`/u/ad`) listelensin mi. */
  showOnProfile?: boolean;
  /** "Yalnız ben": ana düğme "Tek başına oyna" */
  solo?: boolean;
}

/** Ortak dünyada davetle girmiş bir arkadaş; `member`: dünyayı açabilir. */
export interface SharedFriend {
  device: string;
  name: string;
  member: boolean;
}

/** Sahibin ortak dünya görünümü. */
export interface SharedView {
  enabled: boolean;
  friends: SharedFriend[];
  /** Şu an açık olanın adı. */
  openBy: string | null;
  openByMe: boolean;
  /** En güncel hâl bu arkadaşta kaldı; o dönene kadar kimse açamaz. */
  waitingFor: string | null;
  generation: number;
}

/** Katılınan ortak dünyanın durumu. */
export interface JoinShared {
  /** Sahip beni "açabilir" yaptı. */
  member: boolean;
  /** Dünyanın bu bilgisayardaki kopyası. */
  local: string | null;
  syncing: boolean;
  openBy: string | null;
  openByMe: boolean;
  waitingFor: string | null;
  generation: number;
  localGeneration: number;
}

/** Ortak dünya kopyasının inişi (`shared://progress`). */
export interface SharedProgress {
  id: string;
  stage: string;
  done: number;
  total: number;
}

export interface Cover {
  /** auto: ekran görüntülerinden otomatik; manual: kullanıcı seçti */
  kind: "auto" | "manual";
  /** Görselin baskın rengi (#rrggbb) */
  color: string;
  version: number;
}

export interface Shot {
  file: string;
  takenAt: number;
}

export interface ShotList {
  matched: Shot[];
  others: Shot[];
}

export type CoverSource =
  | { type: "screenshot"; file: string }
  | { type: "file"; path: string }
  | { type: "auto" };

// ---- Cubby hesabı (`identity_cmds.rs`) ----

export interface CubbyProfile {
  id: string;
  handle: string;
  displayName: string;
  /** `preset:<n>` ya da `skin`. */
  avatar: string;
  avatarVersion: number;
  profilePublic: boolean;
  createdAt: number;
  /** Web girişi var mı (yoksa "Hesaba çevir"). */
  hasLogin: boolean;
  /** Seçilen profil kapağı (profilde gösterilen dünyanın kısa kodu); null ise otomatik. */
  profileCover?: string | null;
  /** Giyilen kozmetikler. */
  equipped?: Equipped;
}

/** Giyilen kozmetikler: yuva → eşya kimliği (`web/lib/cosmetics-data.ts`). */
export type Equipped = Partial<Record<"frame" | "color" | "title" | "skin" | "cape", string>>;

export interface ProfileDevice {
  key: string;
  label: string;
  addedAt: number;
  lastSeen: number;
  /** Bu cihaz. */
  self: boolean;
}

export interface ProfileView {
  account: CubbyProfile | null;
  devices: ProfileDevice[];
  /** Sunucuya ulaşılamadı; gösterilen önbellekten. */
  offline: boolean;
  /** Bu cihazdan silinmiş, 30 gün içinde geri getirilebilir hesap. */
  restorable?: RestorableAccount | null;
}

export interface RestorableAccount {
  handle: string;
  displayName: string;
  /** saniye */
  deletedAt: number;
}

/** Webden "Uygulamayla gir" kodunu isteyen tarayıcı: yaklaşık yer (IP'den) ve adı. */
export interface WebLoginFrom {
  city: string | null;
  region: string | null;
  country: string | null;
  agent: string;
  /** Kodun istendiği an (ms). */
  at: number | null;
}

export interface ProfileState extends ProfileView {
  /** Oyundaki ad (önerilen `@ad` için). */
  playerName: string | null;
  /** İlk açılış ekranı gösterildi. */
  promptSeen: boolean;
  tourSeen: boolean;
  /** Cubby sunucusunun adresi. */
  web: string;
}

export interface HandleCheck {
  available: boolean;
  handle: string | null;
  /** `bad_handle`, `handle_reserved`, `handle_taken`. */
  reason: string | null;
}

export interface PairStart {
  code: string;
  expiresIn: number;
}

export interface PairStatus {
  status: "pending" | "done" | "expired";
  view: ProfileView | null;
}

/** Webe bağlama: tarayıcıda `url` açılır (kayıt/giriş ya da hızlı profili hesaba çevirme). */
export interface LinkStart {
  code: string;
  expiresIn: number;
  url: string;
}

// ---- Arkadaşlar (`friends_cmds.rs`) ----

/** Listede görünen kişi; `avatar` Cubby sunucusuna göre bağıl adres. */
export interface FriendPerson {
  id: string;
  handle: string;
  name: string;
  avatar: string;
  /** İsteklerde: gönderildiği an (ms). */
  at?: number;
  equipped?: Equipped;
}

export interface PresenceWorld {
  name: string;
  /** Kısa davet kodu (tiresiz). */
  code?: string;
  players: number;
  max: number;
}

export interface Presence {
  state: "online" | "hosting" | "playing";
  world: PresenceWorld | null;
  /** Oyundaki Minecraft adı (arkadaşın eşlikçi modu bildirdiyse). */
  player?: string;
  at: number;
}

export interface Friend extends FriendPerson {
  presence: Presence | null;
}

export interface FriendInvite {
  id: string;
  from: FriendPerson;
  code: string;
  world: string;
  /** Unix saniye (sunucudan). */
  at: number;
}

/** Hesabın kupaları (`web/lib/emblems.ts` `EmblemState`) ve son değişim zamanı. */
export interface EmblemsView {
  progress: Record<string, number>;
  specials: string[];
  shelf: string[];
  at: number;
}

/** Görev ve ilerlemesi (`web/lib/credits.ts` `QuestView`). */
export interface QuestView {
  id: string;
  scope: "daily" | "weekly";
  goal: number;
  cc: number;
  progress: number;
  done: boolean;
}

/** Defter satırı: `reason` tier | special | quest | play | buy. `at` ms; geçmişe yazılmışsa 0. */
export interface CreditRow {
  id: number;
  amount: number;
  reason: string;
  ref: string;
  at: number;
}

/** CC bakiyesi, görevler ve kozmetikler (`web/lib/credits.ts` `CreditState`). */
export interface CreditsView {
  balance: number;
  owned: string[];
  equipped: Equipped;
  /** Bugün arkadaşla doğrulanmış etkin dakika ve ondan gelen CC. */
  today: { minutes: number; cc: number };
  week: string;
  quests: QuestView[];
  recent: CreditRow[];
  /** Süren etkinlikler (`web/lib/credits.ts` `EventView`). */
  events?: EventView[];
  /** Sunucunun saati (ms). */
  now?: number;
}

export interface EventView {
  id: string;
  to: string;
  quest: { goal: number; progress: number; reward: string; done: boolean } | null;
}

export interface FriendsView {
  /** Bu cihaz bir Cubby hesabına bağlı. */
  account: boolean;
  /** Sunucudan en az bir kez alındı. */
  loaded: boolean;
  /** Sunucuya ulaşılamadı; liste eski. */
  offline: boolean;
  friends: Friend[];
  incoming: FriendPerson[];
  outgoing: FriendPerson[];
  invites: FriendInvite[];
}

/** Arkadaşının açtığı dünya. */
export interface FriendOpened {
  from: FriendPerson;
  world: string;
  code: string;
}

/** Yeni gelen istekler, davetler ve açılan dünyalar (uygulama içi bildirim). */
export interface FriendsFresh {
  requests: FriendPerson[];
  invites: FriendInvite[];
  opened: FriendOpened[];
}

export interface AppSettings {
  minecraftDir: string | null;
  useScreenshots: boolean;
  eulaAccepted: boolean;
  /** Modlu dünyaların oyuncuda gereken modları kendi Minecraft'ıma da kurulsun */
  clientSync: boolean;
  /** Oyun içi Cubby: Cubby'den açılan dünyalarda eşlikçi mod oyuna eklenir */
  inGame: boolean;
  /** Hata raporları gönderilsin mi; null = henüz sorulmadı */
  errorReports: boolean | null;
  /** "tr" / "en"; null = bilgisayarın dili */
  language: "tr" | "en" | null;
  /** "full" / "simple"; null = otomatik */
  animations: "full" | "simple" | null;
  /** Yeni sürüm arkada kendiliğinden insin (kurulum yine sorulur) */
  autoUpdate: boolean;
  /** Deneme sürümleri de gelsin */
  betaUpdates: boolean;
  /** Oyundaki adın (davet sayfasında "… seni çağırıyor"); null = Launcher'dan */
  playerName: string | null;
  /** Oyunu açan launcher; null = otomatik (Prism varsa Prism) */
  launcher: Launcher | null;
  /** Prism Launcher'ın exe'si (bulunamadıysa oyuncu seçer) */
  prismExe: string | null;
  /** Cubby hesabının ilk açılış ekranı gösterildi */
  accountPromptSeen?: boolean;
  /** İlk kullanım tanıtımı gösterildi */
  tourSeen?: boolean;
  /** TLauncher'ın exe'si (bulunamadıysa oyuncu seçer) */
  tlauncherExe: string | null;
  /** CurseForge'un exe'si (bulunamadıysa oyuncu seçer) */
  curseforgeExe?: string | null;
  /** Modrinth App'in exe'si (bulunamadıysa oyuncu seçer) */
  modrinthExe?: string | null;
  /** Arkadaşlar çevrimiçi olduğumu görmesin */
  invisible?: boolean;
  /** Yeni istek ve davette Windows bildirimi */
  friendNotifications?: boolean;
}

/** Güncellemenin durumu (Rust `updates::Status`). */
export type UpdateStatus =
  | { state: "idle" | "checking" | "upToDate" | "installing" | "dev" }
  | { state: "available" | "ready"; version: string; notes: string }
  | { state: "downloading"; version: string; downloaded: number; total: number | null }
  | { state: "error"; message: string };

export interface UpdateView {
  /** Çalışan sürüm */
  current: string;
  status: UpdateStatus;
  /** Yalnız `updateStatus`'ta bakılır; olaylarda false */
  minecraftRunning: boolean;
}

/** Dünyayı önceden hazırlama (Chunky) durumu (Rust `perf::Pregen`). */
export interface Pregen {
  state: "idle" | "pending" | "running" | "paused" | "done";
  radius: number;
  chunks: number;
  percent: number;
  etaSecs: number | null;
  /** Biri oyuna girdiği için Cubby duraklattı */
  autoPaused: boolean;
  doneAt: number | null;
}

export type BoostRole = "logic" | "chunks" | "light" | "memory" | "startup" | "network";

/** Hızlandırıcı: Java ayarları + yalnız sunucuda çalışan hızlandırma modları. */
export interface BoostView {
  enabled: boolean;
  /** mods: modlu dünya · vanillaFabric: saf dünya arka planda Fabric · javaOnly: Paper */
  mode: "mods" | "vanillaFabric" | "javaOnly";
  /** Bu dünyada kullanılabilenler; `active`: son açılışta yüklendi */
  mods: { title: string; role: BoostRole; active: boolean }[];
  /** Bu sürüm/yükleyici için olmayanların adları */
  unavailable: string[];
  verified: boolean;
  /** Açıldıktan sonraki ilk açılış çöktü */
  suspect: boolean;
  /** Açık dünyada ayar son açılıştan beri değişti */
  pendingRestart: boolean;
  /** C2ME'nin kullandığı iş parçacığı */
  threads: number;
  lastError: string | null;
}

export interface PerfView {
  pregen: Pregen;
  /** "Can't keep up!" uyarıları: sunucu zorlanıyor */
  overloaded: boolean;
  behindMs: number;
  /** Önceden hazırlama bu dünyada yapılabilir mi (modlu, Paper ya da Hızlandırıcılı saf dünya) */
  supported: boolean;
  chunkyInstalled: boolean;
}

export interface WhatsNew {
  version: string;
  notes: string;
}

export type Launcher = "official" | "tLauncher" | "prism" | "curseForge" | "modrinthApp";

/** Her dünyaya kendi örneğini açan launcher (oyun klasörü `.minecraft` değil). */
export const instanceLauncher = (l: Launcher | null | undefined) => l === "prism" || l === "curseForge" || l === "modrinthApp";

/** Kendi Minecraft'ına mod eşitlemesinin durumu (host). */
export interface ClientStatus {
  state: "off" | "working" | "ok" | "error" | "";
  launcher: Launcher | null;
  /** Launcher'da seçilecek profil adı (resmi) ya da sürüm (TLauncher) */
  pick: string | null;
  mods: number;
  blocked: string[];
  message: string | null;
}

export interface ModItem {
  title: string;
  size: number;
}

/** Modrinth'te olmayan, arkadaşın bilgisayarından gelecek mod: oyuncu onaylamadan kurulmaz. */
export interface HostMod {
  title: string;
  size: number;
  sha1: string;
  /** Yalnız önerilen modlar kurulursa gelir. */
  recommended: boolean;
}

export interface ModCheck {
  launcher: Launcher | null;
  /** Olmadan girilemeyecek, eksik olanlar */
  required: ModItem[];
  recommended: ModItem[];
  /** Eksiklerden Modrinth'te olmayan ve henüz onaylanmamış olanlar. */
  fromHost: HostMod[];
}

export interface JoinProgress {
  id: string;
  title: string;
  index: number;
  count: number;
}

export interface Profile {
  uuid: string;
  name: string;
}

export interface AccessView {
  /** Premium olmayan oyuncular (TLauncher) girebilir mi? */
  offlineMode: boolean;
  whitelistEnabled: boolean;
  whitelist: Profile[];
  ops: string[];
  /** Bu sunucuya daha önce girenler */
  known: string[];
  /** Değişiklik yeniden başlatınca geçerliyse açıklama */
  notice: string | null;
  /** Dünya internete açık mı (premium olmayan modda beyaz liste o zaman zorunlu) */
  internet: boolean;
  /** Yasaklılar; davetle girdiyse cihazı da yasaklı */
  banned: { name: string; deviceBanned: boolean }[];
  /** Ad koruması: davetle giren cihazlara bağlı adlar */
  bound: { name: string; firstSeen: number }[];
}

/**
 * Oyuncunun (istemcinin) bu moda ihtiyacı.
 * required: oyuncuda da kurulu olmalı; recommended: sunucuda çalışır ama bazı özellikleri (ekranlar,
 * tuşlar) oyuncuda da kuruluysa görünür; none: yalnız sunucuda yeterli; clientOnly: sunucuda işe yaramaz.
 */
export type ClientNeed = "required" | "recommended" | "none" | "clientOnly" | "unknown";
export type ModSort = "relevance" | "downloads" | "updated";
/** Keşfet'teki içerik türleri (Rust `ContentKind`). */
export type ContentKind = "mod" | "resourcePack" | "shader" | "dataPack" | "modpack";

export interface ModHit {
  projectId: string;
  slug: string;
  title: string;
  description: string;
  downloads: number;
  /** `media` yolu (modicon/<id>) */
  icon: string | null;
  author: string;
  /** Kartın büyük görseli: `media` yolu (modimg/<id>); yoksa null */
  image: string | null;
  /** Görsel yokken zemin rengi (#rrggbb) */
  color: string | null;
  clientNeed: ClientNeed;
  installed: boolean;
}

export interface ModSearch {
  hits: ModHit[];
  total: number;
  /** Sonraki sayfanın offset'i (gösterilen sonuç sayısından bağımsız) */
  nextOffset: number;
}

export interface ModNamed {
  projectId: string;
  title: string;
}

/** Önizlemenin hızlı parçası (tek istek). */
export interface ModInfo {
  projectId: string;
  title: string;
  description: string;
  /** Modrinth açıklaması (Markdown, içinde HTML olabilir) */
  body: string;
  downloads: number;
  license: string | null;
  url: string;
  icon: string | null;
  /** Galeri resimleri (`media` yolları: modimg/<id>_<n>), öne çıkan önce */
  gallery: string[];
  /** Aynı resimlerin tam boyu (tam ekran görüntüleyici), `gallery` ile aynı sırada */
  galleryFull: string[];
  /** Resimlerin Modrinth'teki başlıkları (yoksa boş) */
  captions: string[];
  /** Modrinth kategori anahtarları (altyapılar çıkarılmış) */
  categories: string[];
  /** Son güncelleme (ISO 8601) */
  updated: string | null;
  links: { kind: "source" | "wiki" | "discord" | "issues"; url: string }[];
  clientNeed: ClientNeed;
  installed: boolean;
}

/** Önizlemenin yavaş parçası: sürüm ve bağımlılık çözümü. */
export interface ModPlan {
  versionNumber: string | null;
  /** Kurulacak sürüm beta/alpha */
  unstable: boolean;
  /** Birlikte kurulacak bağımlılıklar */
  with: ModNamed[];
  missing: ModNamed[];
  conflicts: ModNamed[];
  error: string | null;
}

export interface InstalledMod {
  file: string;
  title: string;
  projectId: string | null;
  versionNumber: string | null;
  icon: string | null;
  clientNeed: ClientNeed | null;
  /** Başka bir mod istediği için kuruldu */
  dependency: boolean;
  /** Modrinth'te tanındı (değilse elle eklenmiş) */
  known: boolean;
  /** Daha yeni sürüm numarası */
  update: string | null;
  /** Hızlandırıcı kurdu: Performans'tan açılıp kapanır */
  managed?: boolean;
  /** Yalnız senin Minecraft'ında (sunucuda yok) */
  own?: boolean;
  /** Etkin shader (yalnız shader'larda) */
  active?: boolean;
  /** Sunucunun girenlere zorunlu gönderdiği kaynak paketi */
  forced?: boolean;
}

/** Kurulu paketler + kısa bilgi notu (ör. "Minecraft açık; yeniden açınca etkin olur"). */
export interface PackList {
  items: InstalledMod[];
  note: string | null;
}

export interface ModProgress {
  id: string;
  title: string;
  downloaded: number;
  total: number | null;
}

/** Paylaşılan davet: kısa kod (`K7M-2QX`) ve web linki; davet sunucusuna ulaşılamadıysa null. */
export interface InviteLinks {
  short: string | null;
  web: string | null;
}

/** Bağlantı hangi yoldan gidiyor: doğrudan ya da aracı sunucu üzerinden. */
export type PathKind = "direct" | "relay" | "unknown";

export interface JoinStatus {
  /** null: henüz denenmedi */
  reachable: boolean | null;
  /** Arkadaşının dünyası şu an çalışıyor mu */
  running: boolean;
  path: PathKind | null;
  error: string | null;
  /** Arkadaşının şu anki mod listesi özeti */
  modsRev: string | null;
  /** Ortak dünyaysa: kim açık, açabilir miyim, kopyam hazır mı. */
  shared?: JoinShared | null;
}

/** Arkadaşının, davetle katılınan dünyası. */
export interface JoinedWorld {
  id: string;
  name: string;
  host: string;
  world: string;
  loader: LoaderKind;
  mcVersion: string;
  loaderVersion: string | null;
  localPort: number;
  addedAt: number;
  /** Modlar kurulduysa Launcher'da seçilecek profil (ya da TLauncher sürümü) */
  profile: string | null;
  gameDir: string | null;
  modsRev: string | null;
  withRecommended: boolean;
  /** Host'un dünya kapağı (arkadaşta da aynı arka plan) */
  cover?: { version: number; color: string } | null;
  /** Dünyanın davet kodu (`K7M-2QX`) */
  code?: string | null;
}

/** Oyundaki eşlikçi modun oturumu (`companion/mod.rs` `CompanionState`). */
export interface CompanionState {
  /** Oyun Cubby'nin dünyasına bağlı. */
  active: boolean;
  world: { kind: "own" | "joined"; id: string; name: string } | null;
  player: string | null;
}

export interface JoinedView {
  world: JoinedWorld;
  status: JoinStatus;
  /** Minecraft'ın sunucu listesindeki adres (127.0.0.1:port) */
  address: string;
}

export interface InvitePreview {
  /** Oyunu açacak launcher (Prism'de sürümü Prism indirir) */
  launcher: Launcher | null;
  name: string;
  loader: LoaderKind;
  mcVersion: string;
  loaderVersion: string | null;
  status: JoinStatus;
  /** Bu bilgisayarın kendi dünyası */
  own: boolean;
  /** Kendi dünyasıysa kimliği ("Dünyana git") */
  ownWorld: string | null;
  alreadyJoined: boolean;
  minecraftDir: string | null;
  minecraftRunning: boolean;
  requiredVersion: string;
  versionInstalled: boolean;
  /** Modlu dünyada oyuncuda eksik modlar (arkadaşına ulaşılabildiyse) */
  mods: ModCheck | null;
  modsError: string | null;
}

/** off: dünya kapalı ya da internete açık değil. */
export type RouteState = "off" | "working" | "ok" | "error";

export interface Route {
  state: RouteState;
  address: string | null;
  message: string | null;
  /** Cubby'nin sitesi dışarıdan bağlanabildi mi; null: denenmedi ya da sürüyor */
  reachable: boolean | null;
  /** Windows Güvenlik Duvarı'nda bu portun kuralı var mı */
  firewall: boolean | null;
  /** Hatanın türü: ipucu buna göre seçilir */
  reason?: "noGateway" | "refused" | "cgnat" | "doubleNat" | "other" | null;
}

export interface ConnectionView {
  lan: string | null;
  internet: boolean;
  /** Modem üzerinden (UPnP) */
  direct: Route;
}

export interface PropertiesView {
  values: Record<string, string>;
  /** false: dünya hiç açılmadı, kalan ayarları sunucu ilk açılışta ekler */
  exists: boolean;
}

export interface SettingsView {
  settings: AppSettings;
  /** Etkin dil (ayar ya da bilgisayarın dili) */
  language: "tr" | "en";
  /** Kullanılan Minecraft klasörü (ayar ya da varsayılan) */
  minecraftDir: string | null;
  screenshotsFound: boolean;
  /** Launcher'dan bulunan oyuncu adı */
  detectedPlayerName: string | null;
  /** .minecraft'tan algılanan launcher (resmi ya da TLauncher) */
  mcLauncher: Launcher | null;
  /** Bulunan Prism Launcher (exe ya da veri klasörü) */
  prismFound: string | null;
  /** Bulunan TLauncher (exe ya da kısayolu) */
  tlauncherFound: string | null;
  /** Bulunan CurseForge (exe ya da Minecraft klasörü) */
  curseforgeFound?: string | null;
  /** Bulunan Modrinth App (exe ya da veri klasörü) */
  modrinthFound?: string | null;
  /** Oyunu şu an açacak launcher */
  activeLauncher: Launcher | null;
  /** TLauncher için kenara alınmış kendi mod sayısı */
  ownModsStashed: number;
}

export interface PlayStats {
  lastPlayedAt: number | null;
  totalMs: number;
}

export type ServerStatus = "stopped" | "starting" | "running" | "stopping" | "crashed";
export type LogStream = "stdout" | "stderr" | "system";

export interface LogLine {
  stream: LogStream;
  line: string;
  ts: number;
}

export interface ServerSnapshot {
  status: ServerStatus;
  logs: LogLine[];
  players: string[];
  rejected: string[];
}

export interface ProcessStats {
  cpu: number;
  memMb: number;
}

export interface GameVersion {
  id: string;
  type: "release" | "snapshot";
  releaseTime: string;
}

export interface GameVersionList {
  latestRelease: string;
  versions: GameVersion[];
}

export interface LoaderVersion {
  version: string;
  stable: boolean;
  /** Paper: "stable" | "beta" | "alpha" */
  channel: string | null;
}

export interface LoaderVersionList {
  versions: LoaderVersion[];
  recommended: string | null;
}

export interface JavaInfo {
  path: string;
  major: number;
  version: string;
  /** Uygulamanın indirdiği JRE */
  managed: boolean;
}

export interface InstanceJava {
  required: number;
  /** Sabitlenmiş java yolu; null = otomatik */
  pinned: string | null;
  /** Başlatınca kullanılacak Java; null ise indirilmesi gerekir */
  selected: JavaInfo | null;
  error: string | null;
}

export interface JavaProgress {
  major: number;
  stage: "download" | "extract";
  downloaded: number;
  total: number | null;
}

export interface SystemInfo {
  totalMemMb: number;
  java: JavaInfo | null;
}

export interface CreateInstanceRequest {
  name: string;
  loader: LoaderKind;
  mcVersion: string;
  loaderVersion: string | null;
  ramMinMb: number;
  ramMaxMb: number;
  /** null: uygulama veri dizini */
  parentDir: string | null;
  /** Premium olmayanlar (TLauncher) girebilsin; açıksa beyaz liste zorunlu */
  offlineMode: boolean;
  /** null: beyaz liste kapalı */
  whitelist: string[] | null;
  /** Mod paketinden kurulum; altyapı ve sürümler paketten alınır */
  modpack?: { projectId: string; versionId: string } | null;
  /** "Yalnız ben": tek başına oynamak için */
  solo?: boolean;
  /** Oyuncunun Minecraft'ındaki bir dünyadan: kopyalanır (asıl dünya yerinde kalır) */
  import?: { path: string; modsDir: string | null; modsVersioned: boolean } | null;
}

/** İçeri aktarılabilecek bir dünya (oyuncunun kendi Minecraft'ında). */
export interface ImportWorld {
  path: string;
  folder: string;
  name: string;
  version: string | null;
  loader: LoaderKind;
  /** ms */
  lastPlayed: number;
  size: number;
  /** data URL */
  icon: string | null;
  source: string;
  modsDir: string | null;
  modsVersioned: boolean;
  modCount: number;
}

/** Mod paketinin bir sürümü (önizlemedeki sürüm seçici). */
export interface PackVersion {
  id: string;
  number: string;
  mc: string;
  loader: LoaderKind;
  unstable: boolean;
}

/** Önizlemedeki mod paketi bilgisi: nasıl bir dünya kurulacak. */
export interface PackPlan {
  versions: PackVersion[];
  versionId: string | null;
  versionNumber: string | null;
  unstable: boolean;
  mc: string | null;
  loader: LoaderKind | null;
  loaderVersion: string | null;
  serverMods: number;
  clientMods: number;
  /** bayt */
  size: number;
  ramMb: number;
  error: string | null;
}

export interface UpdateInstanceRequest {
  name?: string;
  ramMinMb?: number;
  ramMaxMb?: number;
}

/** Launcher'ı açma sonucu ("Başlat ve katıl", arkadaşın dünyasında "Oyna"). */
export interface LaunchResult {
  opened: boolean;
  launcher: Launcher | null;
  /** Launcher'da seçilecek profil (resmi) ya da sürüm (TLauncher) */
  pick: string | null;
  /** Launcher zaten açıktı; profil seçimini görmemiş olabilir */
  wasRunning: boolean;
  /** Oyun menüye uğramadan dünyaya bağlanacak (Minecraft 1.20+) */
  direct: boolean;
  /** Oyun Launcher'sız, doğrudan açıldı (Microsoft girişiyle) */
  game: boolean;
  /** Doğrudan açılamadı, Launcher'a düşüldü: nedeni */
  note: string | null;
  error: string | null;
  /** TLauncher'ın ortak mods klasöründe oyuncunun kendi modları (modlu dünyayla çakışabilir) */
  ownMods: string[];
  /** Oyun içi Cubby bu dünyaya eklenmedi: nedeni (eski sürümlerde yok) */
  companion?: string | null;
  /** Kenara alınan kendi mod sayısı (TLauncher modlu dünyada kendiliğinden ya da Kenara al ile) */
  stashed?: number;
}

export interface Account {
  name: string;
  uuid: string;
  /** Skin PNG adresi */
  skin: string | null;
}

export interface AccountStatus {
  /** Bu sürümde Microsoft girişi var mı */
  enabled: boolean;
  account: Account | null;
}

/** Oyun Launcher'sız açılırken: dosyalar → Java → başlatma */
export interface GameProgress {
  stage: "files" | "java" | "starting";
  done: number;
  total: number;
}

export interface InstallProgress {
  id: string;
  stage: "meta" | "download" | "extract" | "installer" | "import" | "done";
  /** download/extract aşamasında hangi dosya */
  file: "server" | "fabric" | "paper" | "installer" | "java" | "modpack" | null;
  downloaded: number;
  total: number | null;
  /** installer aşamasında installer çıktısının son satırı */
  line: string | null;
}

/** Kontrolcünün yaptığı bir düzeltme (Rust `doctor::Fix`). */
export interface DoctorFix {
  id: string;
  /** Unix ms. */
  at: number;
  title: string;
  undo: { kind: "none" } | { kind: "moves" } | { kind: "startServer"; id: string };
  undone: boolean;
}

/** `doctor://fixed`: düzeltme ya da (düzeltilemeyen durumda) yalnız bir cümle. */
export interface DoctorNotice {
  text: string;
  fix: DoctorFix | null;
}

export const canUndo = (f: DoctorFix) => !f.undone && f.undo.kind !== "none";

export const api = {
  doctorCheck: () => invoke<{ fixed: DoctorFix[]; fixes: DoctorFix[] }>("doctor_check"),
  doctorFixes: () => invoke<DoctorFix[]>("doctor_fixes"),
  doctorUndo: (id: string) => invoke<DoctorFix[]>("doctor_undo", { id }),
  systemInfo: () => invoke<SystemInfo>("system_info"),
  listGameVersions: (loader: LoaderKind, includeSnapshots: boolean) =>
    invoke<GameVersionList>("list_game_versions", { loader, includeSnapshots }),
  listLoaderVersions: (loader: LoaderKind, game: string) =>
    invoke<LoaderVersionList>("list_loader_versions", { loader, game }),
  listInstances: () => invoke<Instance[]>("list_instances"),
  getInstance: (id: string) => invoke<Instance>("get_instance", { id }),
  createInstance: (req: CreateInstanceRequest) => invoke<Instance>("create_instance", { req }),
  importList: () => invoke<ImportWorld[]>("import_list"),
  importInspect: (path: string) => invoke<ImportWorld>("import_inspect", { path }),
  updateInstance: (id: string, changes: UpdateInstanceRequest) =>
    invoke<Instance>("update_instance", { id, changes }),
  deleteInstance: (id: string) => invoke<void>("delete_instance", { id }),
  eulaStatus: (id: string) => invoke<boolean>("eula_status", { id }),
  acceptEula: (id: string) => invoke<void>("accept_eula", { id }),
  /** `join`: sunucu açılınca Launcher da açılsın ("Başlat ve katıl"). */
  startServer: (id: string, join = false) => invoke<void>("start_server", { id, join }),
  stopServer: (id: string) => invoke<void>("stop_server", { id }),
  sendCommand: (id: string, command: string) => invoke<void>("send_command", { id, command }),
  serverSnapshot: (id: string) => invoke<ServerSnapshot>("server_snapshot", { id }),
  openInstanceDir: (id: string) => invoke<void>("open_instance_dir", { id }),
  openContentDir: (id: string) => invoke<void>("open_content_dir", { id }),
  listJava: (refresh: boolean) => invoke<JavaInfo[]>("list_java", { refresh }),
  instanceJava: (id: string) => invoke<InstanceJava>("instance_java", { id }),
  installJava: (major: number) => invoke<JavaInfo>("install_java", { major }),
  setInstanceJava: (id: string, path: string | null) =>
    invoke<Instance>("set_instance_java", { id, path }),
  getSettings: () => invoke<SettingsView>("get_settings"),
  /** Rapor kodu; raporlar kapalıysa null. */
  reportCode: () => invoke<string | null>("report_code"),
  updateSettings: (settings: AppSettings) => invoke<SettingsView>("update_settings", { settings }),
  listScreenshots: (id: string) => invoke<ShotList>("list_screenshots", { id }),
  setCover: (id: string, source: CoverSource) => invoke<Instance>("set_cover", { id, source }),
  playStats: (id: string) => invoke<PlayStats>("play_stats", { id }),
  lanAddress: (id: string) => invoke<string>("lan_address", { id }),
  getProperties: (id: string) => invoke<PropertiesView>("get_properties", { id }),
  updateProperties: (id: string, changes: Record<string, string>) =>
    invoke<PropertiesView>("update_properties", { id, changes }),
  worldAccess: (id: string) => invoke<AccessView>("world_access", { id }),
  lookupPlayer: (name: string, offline: boolean) => invoke<Profile>("lookup_player", { name, offline }),
  whitelistAdd: (id: string, name: string) => invoke<AccessView>("whitelist_add", { id, name }),
  whitelistRemove: (id: string, name: string) => invoke<AccessView>("whitelist_remove", { id, name }),
  setWhitelistEnabled: (id: string, on: boolean) => invoke<AccessView>("set_whitelist_enabled", { id, on }),
  setOfflineMode: (id: string, offline: boolean) => invoke<AccessView>("set_offline_mode", { id, offline }),
  setOp: (id: string, name: string, op: boolean) => invoke<AccessView>("set_op", { id, name, op }),
  kickPlayer: (id: string, name: string) => invoke<void>("kick_player", { id, name }),
  stashOwnMods: () => invoke<number>("stash_own_mods"),
  restoreOwnMods: () => invoke<number>("restore_own_mods"),
  banPlayer: (id: string, name: string) => invoke<AccessView>("ban_player", { id, name }),
  unbanPlayer: (id: string, name: string) => invoke<AccessView>("unban_player", { id, name }),
  unbindName: (id: string, name: string) => invoke<AccessView>("unbind_name", { id, name }),
  connectionStatus: (id: string) => invoke<ConnectionView>("connection_status", { id }),
  setInternet: (id: string, on: boolean) => invoke<ConnectionView>("set_internet", { id, on }),
  netAllowFirewall: (id: string) => invoke<ConnectionView>("net_allow_firewall", { id }),
  /** Sunucu açmadan dünyayı tek oyunculu açar. */
  soloPlay: (id: string) => invoke<LaunchResult>("solo_play", { id }),
  createInvite: (id: string) => invoke<InviteLinks>("create_invite", { id }),
  /** Yeni anahtar; eski linkler ve kodlar geçersiz olur. */
  resetInvite: (id: string) => invoke<InviteLinks>("reset_invite", { id }),
  /** "Profilimde göster": dünya Cubby profilinde listelensin mi. */
  setProfileListed: (id: string, listed: boolean) =>
    invoke<Instance>("instance_set_profile_listed", { id, listed }),
  previewInvite: (code: string) => invoke<InvitePreview>("preview_invite", { code }),
  perfStatus: (id: string) => invoke<PerfView>("perf_status", { id }),
  pregenStart: (id: string, radius: number) => invoke<PerfView>("pregen_start", { id, radius }),
  pregenPause: (id: string) => invoke<PerfView>("pregen_pause", { id }),
  pregenResume: (id: string) => invoke<PerfView>("pregen_resume", { id }),
  pregenCancel: (id: string) => invoke<PerfView>("pregen_cancel", { id }),
  boostStatus: (id: string) => invoke<BoostView>("boost_status", { id }),
  boostSet: (id: string, enabled: boolean) => invoke<BoostView>("boost_set", { id, enabled }),
  updateStatus: () => invoke<UpdateView>("update_status"),
  updateCheck: () => invoke<UpdateView>("update_check"),
  updateDownload: () => invoke<UpdateView>("update_download"),
  /** Dünyaları düzgünce kapatır, kurar; Cubby yeni sürümle açılır. */
  updateInstall: () => invoke<void>("update_install"),
  /** Güncellemeden sonraki ilk açılışta bir kez. */
  updateWhatsNew: () => invoke<WhatsNew | null>("update_whats_new"),
  /** Panoda davet kodu ya da linki varsa yalnız kod (panonun kendisi gelmez). */
  /** Panodaki yazı; yalnız sağ tık menüsünde Yapıştır'a basılınca okunur. */
  clipboardText: () => invoke<string | null>("clipboard_text"),
  clipboardInviteCode: () => invoke<string | null>("clipboard_invite_code"),
  /** `trust`: oyuncunun onayladığı, arkadaşın bilgisayarından gelecek modların sha1'leri. */
  joinWorld: (code: string, force: boolean, installRecommended: boolean, trust: string[]) =>
    invoke<JoinedView>("join_world", { code, force, installRecommended, trust }),
  updateJoinedMods: (id: string, trust: string[]) => invoke<JoinedView>("update_joined_mods", { id, trust }),
  /** Güncellemeden önce onay gereken (Modrinth'te olmayan, yeni) modlar. */
  joinedHostMods: (id: string) => invoke<HostMod[]>("joined_host_mods", { id }),
  playJoined: (id: string) => invoke<LaunchResult>("play_joined", { id }),
  sharedView: (id: string) => invoke<SharedView>("shared_view", { id }),
  setShared: (id: string, members: string[]) => invoke<SharedView>("set_shared", { id, members }),
  disableShared: (id: string) => invoke<SharedView>("disable_shared", { id }),
  forceShared: (id: string) => invoke<SharedView>("force_shared", { id }),
  acceptShared: (joinedId: string) => invoke<string>("accept_shared", { joinedId }),
  openShared: (joinedId: string, join = false) => invoke<void>("open_shared", { joinedId, join }),
  joinOwnShared: (id: string) => invoke<string>("join_own_shared", { id }),
  profileView: (refresh: boolean) => invoke<ProfileState>("profile_view", { refresh }),
  profilePromptSeen: () => invoke<void>("profile_prompt_seen"),
  tourSeen: () => invoke<void>("tour_seen"),
  handleCheck: (handle: string) => invoke<HandleCheck>("handle_check", { handle }),
  profileCreate: (handle: string, name: string, avatar: string, label: string) =>
    invoke<ProfileView>("profile_create", { handle, name, avatar, label }),
  profileUpdate: (v: { handle?: string; name?: string; avatar?: string; public?: boolean; cover?: string }) =>
    invoke<ProfileView>("profile_update", v),
  profileSkinFile: (path: string) => invoke<ProfileView>("profile_skin_file", { path }),
  profileSkinPremium: (name: string) => invoke<ProfileView>("profile_skin_premium", { name }),
  /** Hesap açılmadan önce skin önizlemesi (`data:` adresi); dosya ya da premium ad. */
  skinPreview: (v: { path?: string; name?: string }) => invoke<string>("skin_preview", v),
  pairStart: (label: string) => invoke<PairStart>("pair_start", { label }),
  pairStatus: () => invoke<PairStatus>("pair_status"),
  pairApprove: (code: string) => invoke<{ view: ProfileView; added: string }>("pair_approve", { code }),
  linkStart: (label: string) => invoke<LinkStart>("link_start", { label }),
  linkStatus: () => invoke<PairStatus>("link_status"),
  /** Webdeki "Cubby uygulamasıyla gir" kodu; hesabın adını döner. */
  webloginPeek: (code: string) => invoke<WebLoginFrom>("weblogin_peek", { code }),
  webloginApprove: (code: string) => invoke<string>("weblogin_approve", { code }),
  deviceRename: (target: string, label: string) => invoke<ProfileView>("device_rename", { target, label }),
  deviceRemove: (target: string) => invoke<ProfileView>("device_remove", { target }),
  profileDelete: () => invoke<ProfileView>("profile_delete"),
  profileRestore: () => invoke<ProfileView>("profile_restore"),
  friendsView: (refresh: boolean) => invoke<FriendsView>("friends_view", { refresh }),
  /** Hesap yoksa null. */
  emblemsGet: () => invoke<EmblemsView | null>("emblems_get"),
  /** Videolardaki kodun rozeti (`web/lib/bird.ts`). */
  emblemsBird: () => invoke<EmblemsView>("emblems_bird"),
  emblemsSetShelf: (keys: string[]) => invoke<string[]>("emblems_set_shelf", { keys }),
  creditsGet: () => invoke<CreditsView | null>("credits_get"),
  /** Siteden son indirilen mağaza kataloğu (denetlenmemiş JSON; `web/lib/catalog.ts` `parseCatalog`). */
  catalogGet: () => invoke<unknown>("catalog_get"),
  cosmeticsBuy: (id: string) => invoke<CreditsView>("cosmetics_buy", { id }),
  cosmeticsEquip: (slot: string, id: string | null) => invoke<CreditsView>("cosmetics_equip", { slot, id }),
  /** `accepted`: karşı taraf da istemişti, arkadaş olundu. */
  friendRequest: (handle: string) => invoke<"sent" | "accepted">("friend_request", { handle }),
  friendAccept: (account: string) => invoke<FriendsView>("friend_accept", { account }),
  friendDecline: (account: string) => invoke<FriendsView>("friend_decline", { account }),
  friendCancel: (account: string) => invoke<FriendsView>("friend_cancel", { account }),
  friendRemove: (account: string) => invoke<FriendsView>("friend_remove", { account }),
  /** Arkadaşı dünyana çağırır (kısa kod yoksa önce alınır). */
  friendInvite: (account: string, instanceId: string) => invoke<void>("friend_invite", { account, instanceId }),
  friendDismiss: (id: string) => invoke<FriendsView>("friend_dismiss", { id }),
  friendSuggestions: () => invoke<FriendPerson[]>("friend_suggestions"),
  friendsLink: () => invoke<string>("friends_link"),
  accountStatus: () => invoke<AccountStatus>("account_status"),
  accountLogin: () => invoke<Account>("account_login"),
  accountLogout: () => invoke<void>("account_logout"),
  openGameLog: () => invoke<void>("open_game_log"),
  clientStatus: (id: string) => invoke<ClientStatus>("client_status", { id }),
  clientResync: (id: string) => invoke<void>("client_resync", { id }),
  listJoined: () => invoke<JoinedView[]>("list_joined"),

  // Oyun içi Cubby (`companion/`): oyundaki eşlikçi moda gösterilecek görünüm ve görseller.
  companionState: () => invoke<CompanionState | null>("companion_state"),
  companionPublish: (view: unknown) => invoke<void>("companion_publish", { view }),
  companionAsset: (key: string, png: string) => invoke<void>("companion_asset", { key, png }),
  companionAssetCover: (key: string, kind: "own" | "joined", id: string) =>
    invoke<void>("companion_asset_cover", { key, kind, id }),
  companionAssetSkin: (key: string, src: string) => invoke<void>("companion_asset_skin", { key, src }),
  companionEvent: (event: { type: string } & Record<string, unknown>) => invoke<void>("companion_event", { event }),
  removeJoined: (id: string) => invoke<void>("remove_joined", { id }),
  readdServerEntry: (id: string, force: boolean) => invoke<void>("readd_server_entry", { id, force }),
  serverEntryExists: (id: string) => invoke<boolean>("server_entry_exists", { id }),
  refreshJoined: (id: string) => invoke<JoinedView>("refresh_joined", { id }),
  takePendingInvite: () => invoke<string | null>("take_pending_invite"),
  /** `wide`: aynı sürüm ailesinin öbür yamaları da (26.3 → 26.3.x). */
  modsSearch: (id: string, query: string, category: string | null, sort: ModSort, offset: number, wide = false) =>
    invoke<ModSearch>("mods_search", { id, query, category, sort, offset, wide }),
  modsProject: (id: string, projectId: string) => invoke<ModInfo>("mods_project", { id, projectId }),
  modsPlan: (id: string, projectId: string) => invoke<ModPlan>("mods_plan", { id, projectId }),
  modsInstall: (id: string, projectId: string) => invoke<InstalledMod[]>("mods_install", { id, projectId }),
  modsInstalled: (id: string) => invoke<InstalledMod[]>("mods_installed", { id }),
  modsRemove: (id: string, file: string) => invoke<InstalledMod[]>("mods_remove", { id, file }),
  modsUpdate: (id: string, file: string) => invoke<InstalledMod[]>("mods_update", { id, file }),
  modsUpdateAll: (id: string) => invoke<InstalledMod[]>("mods_update_all", { id }),

  /** Paketler (kaynak paketi, shader, veri paketi). `world`: dünya kimliği ya da `join:<id>`. */
  contentSearch: (world: string, kind: ContentKind, query: string, category: string | null, sort: ModSort, offset: number) =>
    invoke<ModSearch>("content_search", { world, kind, query, category, sort, offset }),
  contentProject: (world: string, kind: ContentKind, projectId: string) =>
    invoke<ModInfo>("content_project", { world, kind, projectId }),
  contentPlan: (world: string, kind: ContentKind, projectId: string) =>
    invoke<ModPlan>("content_plan", { world, kind, projectId }),
  modpackPlan: (projectId: string, versionId: string | null) =>
    invoke<PackPlan>("modpack_plan", { projectId, versionId }),
  contentInstalled: (world: string, kind: ContentKind) => invoke<PackList>("content_installed", { world, kind }),
  contentInstall: (world: string, kind: ContentKind, projectId: string) =>
    invoke<PackList>("content_install", { world, kind, projectId }),
  contentRemove: (world: string, kind: ContentKind, file: string) =>
    invoke<PackList>("content_remove", { world, kind, file }),
  contentUpdate: (world: string, kind: ContentKind, file: string) =>
    invoke<PackList>("content_update", { world, kind, file }),
  contentActivateShader: (world: string, file: string) =>
    invoke<PackList>("content_activate_shader", { world, file }),
  contentForcePack: (world: string, file: string | null) => invoke<PackList>("content_force_pack", { world, file }),
};

/**
 * `media://` protokolünden görsel adresi: `cover/<id>`, `thumb/<id>`, `joinedcover/<id>`,
 * `joinedthumb/<id>`, `shot/<dosya>`.
 * `v` önbellek kırıcı (kapak sürümü).
 */
export function mediaUrl(path: string, v?: number | string): string {
  if (import.meta.env.DEV && IS_MOCK) return mockMediaUrl(path);
  const base = convertFileSrc("", "media");
  return `${base}${path}${v !== undefined ? `?v=${v}` : ""}`;
}

/** Mock modunda gerçek görsel yok: dosya adından üretilen degrade manzara. */
function mockMediaUrl(path: string): string {
  // localStorage.mockCovers = '{"mock-1":"/x.jpg","shot":["/a.jpg"]}': ekran görüntüsü çekerken gerçek görseller.
  const real = typeof localStorage !== "undefined" ? localStorage.getItem("mockCovers") : null;
  if (real) {
    const map = JSON.parse(real) as Record<string, string | string[]>;
    const key = path.replace(/^(joined)?(cover|thumb)\//, "");
    if (typeof map[key] === "string") return map[key];
    // Tam boy galeri görseli (`_<n>f`) yoksa küçüğü.
    const small = key.replace(/(_\d+)f$/, "$1");
    if (typeof map[small] === "string") return map[small];
    const shots = map.shot;
    if (path.startsWith("shot/") && Array.isArray(shots)) {
      let n = 0;
      for (const c of path) n = (n * 31 + c.charCodeAt(0)) % 9973;
      return shots[n % shots.length];
    }
  }
  let h = 0;
  for (const c of path.replace(/^(joined)?(cover|thumb)\//, "")) h = (h * 31 + c.charCodeAt(0)) % 360;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 90" preserveAspectRatio="none">
    <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${h},55%,62%)"/><stop offset="1" stop-color="hsl(${(h + 40) % 360},45%,35%)"/></linearGradient></defs>
    <rect width="160" height="90" fill="url(#s)"/>
    <path d="M0 62 L30 48 L55 58 L85 38 L115 54 L160 42 L160 90 L0 90Z" fill="hsl(${(h + 90) % 360},40%,28%)"/>
    <path d="M0 74 L40 64 L80 72 L120 60 L160 70 L160 90 L0 90Z" fill="hsl(${(h + 100) % 360},35%,18%)"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/** Klasör seçme penceresi; iptal edilirse null. */
export async function pickFolder(title: string): Promise<string | null> {
  if (import.meta.env.DEV && IS_MOCK) return "D:\\Oyunlar\\Sunucular";
  const picked = await openDialog({ directory: true, multiple: false, title });
  return typeof picked === "string" ? picked : null;
}

/** Program (.exe) seçme penceresi; iptal edilirse null. */
export async function pickExe(title: string): Promise<string | null> {
  if (import.meta.env.DEV && IS_MOCK) return "C:\\Users\\sen\\AppData\\Local\\Programs\\PrismLauncher\\prismlauncher.exe";
  const picked = await openDialog({
    multiple: false,
    title,
    filters: [{ name: "Program", extensions: ["exe"] }],
  });
  return typeof picked === "string" ? picked : null;
}

/** Resim dosyası seçme penceresi; iptal edilirse null. */
export async function pickImage(title: string): Promise<string | null> {
  if (import.meta.env.DEV && IS_MOCK) return "C:\\Resimler\\kapak.png";
  const picked = await openDialog({
    multiple: false,
    title,
    filters: [{ name: "Resim", extensions: ["png", "jpg", "jpeg"] }],
  });
  return typeof picked === "string" ? picked : null;
}

/** Skin (PNG) seçme penceresi; iptal edilirse null. */
export async function pickSkin(title: string): Promise<string | null> {
  if (import.meta.env.DEV && IS_MOCK) return "C:\\Resimler\\skin.png";
  const picked = await openDialog({ multiple: false, title, filters: [{ name: "PNG", extensions: ["png"] }] });
  return typeof picked === "string" ? picked : null;
}

/** Varsayılan tarayıcıda açar. */
export function openExternal(url: string) {
  if (import.meta.env.DEV && IS_MOCK) {
    window.open(url, "_blank");
    return;
  }
  openUrl(url).catch(console.error);
}

/** Bazı Rust hataları arayüzün tanıdığı bir kodla başlar: `[NOT_APPROVED] …`. */
const CODE = /^\[([A-Z_]+)\] /;

function rawError(e: unknown): string {
  if (typeof e === "string") return e;
  if (e instanceof Error) return e.message;
  return String(e);
}

/** Rust hataları string olarak gelir; varsa kod öneki atılır. */
export function errorMessage(e: unknown): string {
  return rawError(e).replace(CODE, "");
}

/** Hatanın kodu (`NOT_APPROVED` gibi); kodsuz hatalarda null. */
export function errorCode(e: unknown): string | null {
  return CODE.exec(rawError(e))?.[1] ?? null;
}
