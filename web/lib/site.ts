/**
 * Ana site (`/`): tek, kaydırılan sayfa. Akış: ilk ekranda kendi kendine yazılan grup sohbeti → "Bir akşam"
 * hikâyesi (saat ilerledikçe yandaki Cubby penceresi o anı gösterir, gökyüzü kararır) → Özellikler
 * (her biri hikâyeden bir alıntıyla açılır) → Katıl (gerçek davet araması) → SSS → İndir. Üst çubuk ve
 * alt bilgi `theme.ts`'ten. Sunucuda iki dilde üretilir; betik nonce'lu, metinleri JSON'da.
 */

import { TEXT as INVITE, type Lang } from "./i18n.js";
import { formatSize, type LatestRelease } from "./release.js";
import { CONTACT, DOWNLOAD_PATH, documentHtml, esc as e, LOGO, RELEASES_URL, skinFace, type HeaderUser } from "./theme.js";

/** [yüz, ad, mesaj, ben mi]; mesaj "@invite" ise davet kartı. */
type Msg = [number, string, string, boolean?];
interface Beat {
  s: "none" | "setup" | "invite" | "launch" | "disc" | "boost" | "next";
  t: string;
  sub: string;
  /** Gökyüzünün kararması (0–1). */
  n: number;
  msgs: Msg[];
  note?: string;
}

const TEXT = {
  tr: {
    title: "Cubby — Arkadaşlarınla kendi Minecraft dünyan",
    desc: "Cubby, Minecraft sunucunu senin bilgisayarında kurar ve açar; arkadaşların 6 karakterlik bir kodla girer. Port açmak yok, kiralık sunucu yok.",
    heroTitle: "Arkadaşlarınla Minecraft, kendi bilgisayarında.",
    heroLead: "Cubby sunucuyu senin bilgisayarında kurar ve açar. Arkadaşların 6 karakterlik bir kodla girer: port açmak yok, kiralık sunucu yok.",
    download: "Windows için indir",
    haveCode: "Davet kodum var",
    meta: (r: LatestRelease | null) =>
      ["Ücretsiz", "Windows 10 / 11", r && formatSize(r.size), "Açık kaynak"].filter(Boolean).join(" · "),
    cue: "Bir akşam nasıl geçiyor, gör",
    group: "Akşam ekibi",
    chat: [
      [2, "Ali", "Bu akşam Minecraft açalım mı?"],
      [4, "Zeynep", "Sunucuyu kim açacak? Port işiyle uğraşamam"],
      [0, "Fırat", "Cubby'de açtım, kod geliyor", true],
      [0, "Fırat", "@invite", true],
      [2, "Ali", "Girdim bile"],
      [6, "Mert", "Ben de geliyorum, link nerede"],
      [4, "Zeynep", "Bende TLauncher var, olur mu?"],
      [0, "Fırat", "Olur, Cubby onunla açıyor", true],
    ] as Msg[],
    world: "Kardeşlerle survival",
    calls: "Fırat seni çağırıyor",
    open: "Açık",
    storyTitle: "Bir akşam, dört arkadaş.",
    storyLead: "Cubby'yi anlatmanın en kısa yolu: bir akşamı baştan sona izle.",
    beats: [
      { s: "none", t: "19:40", sub: "Plan", n: 0.5, msgs: [[2, "Ali", "Bu akşam Minecraft açalım mı?"], [4, "Zeynep", "Sunucuyu kim açacak? Geçen sefer port ayarıyla iki saat uğraştık"], [6, "Mert", "Kiralık sunucuya her ay para vermem, ben yokum"]] },
      { s: "setup", t: "19:42", sub: "Kurulum", n: 0.76, msgs: [[0, "Fırat", "Durun, Cubby'de açıyorum. Bir dakika", true]], note: "Cubby sunucuyu, Java'yı ve modları kendisi indirir. Modem ayarına dokunmazsın." },
      { s: "invite", t: "19:45", sub: "Davet", n: 0.6, msgs: [[0, "Fırat", "Kod geldi", true], [0, "Fırat", "@invite", true], [2, "Ali", "Girdim bile"]] },
      { s: "launch", t: "19:47", sub: "Launcher", n: 0.66, msgs: [[4, "Zeynep", "Bende TLauncher var, olur mu?"], [0, "Fırat", "Olur, Cubby senin launcher'ınla açıyor. Modları da kendisi kuruyor", true]] },
      { s: "disc", t: "20:30", sub: "Keşfet", n: 0.76, msgs: [[6, "Mert", "Gece oldu, shader koyalım"], [0, "Fırat", "Keşfet'ten tek tık. Photon koydum", true]] },
      { s: "boost", t: "22:15", sub: "Hızlandırıcı", n: 0.86, msgs: [[2, "Ali", "Sunucu biraz kasıyor sanki"], [0, "Fırat", "Cubby de söyledi, Hızlandırıcı'yı açtım. Düzeldi mi?", true], [2, "Ali", "Tereyağı"]] },
      { s: "next", t: "Ertesi gün", sub: "17:05", n: 0.42, msgs: [[4, "Zeynep", "Fırat dünyayı açmış, bildirim geldi. Giriyorum"]], note: "Cubby hesabıyla arkadaşlarını eklersen, dünyanı açtığında haber alırlar." },
    ] as Beat[],
    win: {
      play: "Oyna",
      discover: "Keşfet",
      friends: "Arkadaşlar",
      myWorlds: "DÜNYALARIM",
      wsub: "Açık · 1 oyuncu",
      world2: "Ada macerası",
      w2sub: "Saf Minecraft · 1.21.11",
      tools: ["Oyuncular", "Dünya ayarları", "Davet et", "Kapak resmi"],
      kind: "Modlu dünya · Minecraft 1.21.11",
      counts: { none: "Fırat oyunda", setup: "Hazırlanıyor", invite: "Ali bağlandı", launch: "3 oyuncu bağlı", disc: "4 oyuncu bağlı", boost: "4 oyuncu bağlı", next: "Zeynep bağlanıyor" },
      setupTitle: "Dünya hazırlanıyor",
      setupText: "Gereken her şeyi Cubby indiriyor.",
      setupSteps: ["Minecraft sunucusu 1.21.11", "Java 21", "12 mod, gerektirdikleriyle"],
      inviteTitle: "Arkadaşını davet et",
      inviteText: "Kodu gönder; Cubby'de Katıl'a yazsın.",
      launchTitle: "Zeynep katılıyor",
      launchText: "Oyun onun launcher'ıyla açılır.",
      picked: "Sürüm seçili",
      shader: "Shader",
      installed: "Kuruldu",
      install: "Kur",
      boostTitle: "Hızlandırıcı · Etkin",
      boostText: "Oyunun davranışı değişmez; arkadaşların bir şey kurmaz.",
      on: "Açık",
      toastTitle: "Fırat dünyasını açtı",
      toastSub: "Kardeşlerle survival · Katıl",
    },
    storyEnd: "Hikâye bu kadar. Şimdi ayrıntılar.",
    featuresTitle: "Cubby'de neler var",
    featuresLead: "O akşam olan her şey, bir de yakından.",
    disc: {
      quote: "Gece oldu, shader koyalım",
      title: "Mod, shader, kaynak paketi. Tek tık.",
      text: "Modrinth'in tamamı uygulamanın içinde. Dünyanın sürümüne uyanı, gerektirdikleriyle birlikte kurar.",
      points: ["Mod paketinden tek tıkla yeni dünya", "Arkadaşın gereken modları kendiliğinden alır", "Güncellemeler tek düğmeyle"],
    },
    launch: {
      quote: "Bende TLauncher var, olur mu?",
      title: "Arkadaşın hangi launcher'ı kullanırsa",
      text: "Cubby oyunu arkadaşının zaten kullandığı launcher'la açar. Hesabına dokunmaz.",
      list: [
        ["Minecraft Launcher", "Resmî launcher; Cubby doğru sürümü hazırlar."],
        ["Prism Launcher", "Tek tık: oyun doğrudan dünyada açılır."],
        ["TLauncher", "Dünyanın sürümü seçili gelir, modlar kurulu."],
      ],
    },
    boost: {
      num: "1,5×",
      numSub: "daha hızlı dünya hazırlama (ölçtük)",
      quote: "Sunucu biraz kasıyor sanki",
      title: "Zayıf bilgisayarda da akıcı",
      text: "Hızlandırıcı oyunun davranışını değiştirmeden sunucuyu hızlandırır; saf Minecraft dünyalarında da çalışır.",
      points: ["Sunucu zorlanırsa söyler ve çözüm önerir", "Dünyayı önceden hazırlar, yeni yerlerde takılma azalır", "Arkadaşın hiçbir şey kurmaz"],
    },
    players: {
      title: "Kim girer, sen seçersin",
      text: "Beyaz liste, yöneticiler, atma ve yasaklama tek ekranda. Premium olmayan arkadaşlar da güvenle girer.",
      points: ["Kimse senin adınla giremez", "Yasaklanan, adını değiştirse de giremez", "Kimin oyunda olduğu her an belli"],
      rows: [
        [0, "Fırat", "Yönetici · bu bilgisayar", "Oyunda", "on"],
        [2, "Ali", "İzmir'den bağlı · 2 saattir", "Oyunda", "on"],
        [4, "Zeynep", "TLauncher · adı bu cihaza bağlı", "Oyunda", "on"],
        [6, "Mert", "Beyaz listede", "Çevrim dışı", ""],
        [3, "xX_trol_Xx", "Yasaklandı · ad değişse de giremez", "Yasaklı", "ban"],
      ] as [number, string, string, string, string][],
    },
    friends: {
      quote: "Fırat dünyayı açmış, bildirim geldi",
      title: "Arkadaşların hep bir tık uzakta",
      text: "Cubby hesabıyla bir profilin olur. Arkadaşlarını ekle; dünyanı açınca haber alsınlar, açık dünyalarına tek tıkla gir.",
      points: ["Kullanıcı adıyla ya da profil linkiyle ekle", "Herkese açık profil ya da yalnız arkadaşlara", "İstersen görünmez ol"],
      count: "@firat · 12 arkadaş",
      openPlayers: "Açık · 3 oyuncu",
      closed: "Kapalı",
      add: "Arkadaş ekle",
      share: "Profili paylaş",
    },
    joinTitle: "Kodun mu var?",
    joinLead: "Arkadaşının attığı 6 karakteri yaz; dünyayı, açık olup olmadığını ve seni kimin çağırdığını hemen gör.",
    find: "Bul",
    tryText: ["Kodun yoksa ", "örneği dene", ". Linkin tamamını da yapıştırabilirsin."],
    invitePage: "Davet sayfası",
    j: {
      hint: "",
      badChar: "0, O, 1, I ve L kodlarda yok; birbirine karışmasınlar diye.",
      checking: "Bakılıyor…",
      notFound: "Bu kodla bir davet yok. Kod yenilenmiş olabilir; arkadaşından yenisini iste.",
      offline: "Bağlanamadım. İnternetini kontrol edip tekrar dene.",
      found: "Davet bulundu.",
      sample: "Bu bir örnek; gerçek kod arkadaşından gelir.",
      sampleTech: "Fabric · Minecraft 1.21.11",
      sampleLine: "Açık · 3 oyuncu oyunda",
    },
    faqTitle: "Sık sorulanlar",
    faqLead: ["Cevabını bulamazsan ", " adresine yaz."],
    faq: [
      ["Ücretsiz mi?", "Evet. Sunucu senin bilgisayarında çalışır; kiralık sunucu ya da abonelik yok."],
      ["Arkadaşımın da Cubby'si olmalı mı?", "Kodla katılmak için evet; ücretsiz ve bir dakikada kurulur. Aynı evdeysen ya da modemden internete açtıysan Cubby'siz adresle de girebilir."],
      ["Modlu dünyada arkadaşım modları nasıl kurar?", "Kurmaz. Cubby'de katılırken dünyada gereken modlar kendiliğinden iner ve oyun doğru sürümle açılır."],
      ["Bilgisayarım kapanınca ne olur?", "Dünya senin bilgisayarında durur; sen açınca arkadaşların girebilir. Kapalıyken davet sayfası \"Şu an kapalı\" der."],
      ["TLauncher ile oynayan arkadaşım girebilir mi?", "Evet. Cubby her adı o adla ilk giren arkadaşın bilgisayarına bağlar; başkası o adla giremez. İstersen beyaz listeyle yalnız eklediğin isimlere açarsın."],
      ["Windows uyarı veriyor, güvenli mi?", "Cubby henüz kod imzası almadığı için Windows \"bilinmeyen yayımcı\" diyebilir. \"Ek bilgi\" › \"Yine de çalıştır\" ile açılır. Kaynak kodu GitHub'da incelenebilir."],
      ["Cubby nasıl güncellenir?", "Kendiliğinden. Yeni sürüm arka planda iner, üst çubukta \"Güncelleme hazır\" görünür; tek tıkla yeniden başlar."],
      ["Mac ya da Linux'ta çalışır mı?", "Şimdilik yalnız Windows 10 ve 11."],
    ],
    dlTitle: "Bu akşam sıra sende.",
    notes: "Sürüm notları",
    trust: ["Ücretsiz", "Kendini günceller", "Reklam yok", "Açık kaynak"],
    dlNote: "Windows \"bilinmeyen yayımcı\" derse: Ek bilgi › Yine de çalıştır.",
  },
  en: {
    title: "Cubby — Your own Minecraft world with your friends",
    desc: "Cubby sets up and runs your Minecraft server on your own computer; your friends join with a 6-character code. No port forwarding, no rented server.",
    heroTitle: "Minecraft with your friends, on your own computer.",
    heroLead: "Cubby sets up and opens the server on your computer. Your friends join with a 6-character code: no port forwarding, no rented server.",
    download: "Download for Windows",
    haveCode: "I have a code",
    meta: (r: LatestRelease | null) =>
      ["Free", "Windows 10 / 11", r && formatSize(r.size), "Open source"].filter(Boolean).join(" · "),
    cue: "See how an evening goes",
    group: "Evening crew",
    chat: [
      [2, "Ali", "Minecraft tonight?"],
      [4, "Zeynep", "Who's hosting? I'm not doing ports again"],
      [0, "Fırat", "Opened it in Cubby, code incoming", true],
      [0, "Fırat", "@invite", true],
      [2, "Ali", "Already in"],
      [6, "Mert", "Coming too, where's the link"],
      [4, "Zeynep", "I use TLauncher, is that ok?"],
      [0, "Fırat", "Yep, Cubby opens it with that", true],
    ] as Msg[],
    world: "Survival with the crew",
    calls: "Fırat is inviting you",
    open: "Open",
    storyTitle: "One evening, four friends.",
    storyLead: "The shortest way to explain Cubby: watch one evening from start to finish.",
    beats: [
      { s: "none", t: "19:40", sub: "The plan", n: 0.5, msgs: [[2, "Ali", "Minecraft tonight?"], [4, "Zeynep", "Who's hosting? Last time we spent two hours on port forwarding"], [6, "Mert", "Not paying for a rented server every month, count me out"]] },
      { s: "setup", t: "19:42", sub: "Setup", n: 0.76, msgs: [[0, "Fırat", "Hold on, opening it in Cubby. One minute", true]], note: "Cubby downloads the server, Java and the mods by itself. You never touch your router." },
      { s: "invite", t: "19:45", sub: "Invite", n: 0.6, msgs: [[0, "Fırat", "Here's the code", true], [0, "Fırat", "@invite", true], [2, "Ali", "Already in"]] },
      { s: "launch", t: "19:47", sub: "Launcher", n: 0.66, msgs: [[4, "Zeynep", "I use TLauncher, is that ok?"], [0, "Fırat", "Yep, Cubby opens it with your launcher. It installs the mods too", true]] },
      { s: "disc", t: "20:30", sub: "Discover", n: 0.76, msgs: [[6, "Mert", "It's night, let's add shaders"], [0, "Fırat", "One click in Discover. Added Photon", true]] },
      { s: "boost", t: "22:15", sub: "Booster", n: 0.86, msgs: [[2, "Ali", "Server feels a bit laggy"], [0, "Fırat", "Cubby said so too, turned on the Booster. Better?", true], [2, "Ali", "Smooth as butter"]] },
      { s: "next", t: "Next day", sub: "17:05", n: 0.42, msgs: [[4, "Zeynep", "Fırat opened the world, got a notification. Joining"]], note: "Add your friends with a Cubby account and they hear about it when you open your world." },
    ] as Beat[],
    win: {
      play: "Play",
      discover: "Discover",
      friends: "Friends",
      myWorlds: "MY WORLDS",
      wsub: "Open · 1 player",
      world2: "Island adventure",
      w2sub: "Vanilla · 1.21.11",
      tools: ["Players", "World settings", "Invite", "Cover image"],
      kind: "Modded world · Minecraft 1.21.11",
      counts: { none: "Fırat is playing", setup: "Getting ready", invite: "Ali connected", launch: "3 players connected", disc: "4 players connected", boost: "4 players connected", next: "Zeynep is connecting" },
      setupTitle: "Preparing the world",
      setupText: "Cubby is downloading everything it needs.",
      setupSteps: ["Minecraft server 1.21.11", "Java 21", "12 mods, with dependencies"],
      inviteTitle: "Invite a friend",
      inviteText: "Send the code; they type it into Join in Cubby.",
      launchTitle: "Zeynep is joining",
      launchText: "The game opens with her launcher.",
      picked: "Version selected",
      shader: "Shader",
      installed: "Installed",
      install: "Install",
      boostTitle: "Booster · On",
      boostText: "The game plays the same; your friends install nothing.",
      on: "On",
      toastTitle: "Fırat opened their world",
      toastSub: "Survival with the crew · Join",
    },
    storyEnd: "That's the story. Now the details.",
    featuresTitle: "What's in Cubby",
    featuresLead: "Everything from that evening, up close.",
    disc: {
      quote: "It's night, let's add shaders",
      title: "Mods, shaders, resource packs. One click.",
      text: "All of Modrinth inside the app. It installs what fits your world's version, along with everything it needs.",
      points: ["A new world from a modpack in one click", "Friends get the mods they need automatically", "Updates with one button"],
    },
    launch: {
      quote: "I use TLauncher, is that ok?",
      title: "Whatever launcher your friend uses",
      text: "Cubby opens the game with the launcher your friend already uses. Their account stays untouched.",
      list: [
        ["Minecraft Launcher", "The official launcher; Cubby prepares the right version."],
        ["Prism Launcher", "One click: the game opens straight into the world."],
        ["TLauncher", "The world's version comes preselected, mods installed."],
      ],
    },
    boost: {
      num: "1.5×",
      numSub: "faster world pre-generation (we measured)",
      quote: "Server feels a bit laggy",
      title: "Smooth even on a weak PC",
      text: "The Booster speeds up the server without changing how the game plays; it works on vanilla worlds too.",
      points: ["Tells you when the server struggles, with fixes", "Pre-generates the world so new areas don't stutter", "Friends install nothing"],
    },
    players: {
      title: "You choose who gets in",
      text: "Whitelist, operators, kicking and banning on one screen. Non-premium friends can join safely too.",
      points: ["Nobody can join under your name", "Banned players stay out even with a new name", "Always see who's online"],
      rows: [
        [0, "Fırat", "Operator · this computer", "Online", "on"],
        [2, "Ali", "Connected from İzmir · 2 hours", "Online", "on"],
        [4, "Zeynep", "TLauncher · name tied to this device", "Online", "on"],
        [6, "Mert", "On the whitelist", "Offline", ""],
        [3, "xX_trol_Xx", "Banned · a new name won't help", "Banned", "ban"],
      ] as [number, string, string, string, string][],
    },
    friends: {
      quote: "Fırat opened the world, got a notification",
      title: "Your friends, always one click away",
      text: "A Cubby account gives you a profile. Add your friends; they hear when you open your world, and you join theirs in one click.",
      points: ["Add by username or profile link", "Public profile, or friends only", "Go invisible if you like"],
      count: "@firat · 12 friends",
      openPlayers: "Open · 3 players",
      closed: "Closed",
      add: "Add friend",
      share: "Share profile",
    },
    joinTitle: "Got a code?",
    joinLead: "Type the 6 characters your friend sent and see the world, whether it's open and who's inviting you.",
    find: "Find",
    tryText: ["No code? ", "Try the example", ". You can paste the whole link too."],
    invitePage: "Invite page",
    j: {
      hint: "",
      badChar: "Codes never use 0, O, 1, I or L, so they can't be mixed up.",
      checking: "Looking it up…",
      notFound: "There's no invite with this code. It may have been renewed; ask your friend for a new one.",
      offline: "Couldn't connect. Check your internet and try again.",
      found: "Invite found.",
      sample: "This is an example; a real code comes from your friend.",
      sampleTech: "Fabric · Minecraft 1.21.11",
      sampleLine: "Open · 3 players online",
    },
    faqTitle: "Frequently asked",
    faqLead: ["Can't find your answer? Write to ", "."],
    faq: [
      ["Is it free?", "Yes. The server runs on your computer; no rented server, no subscription."],
      ["Does my friend need Cubby too?", "To join with a code, yes; it's free and installs in a minute. On the same home network, or if you opened it to the internet, they can also join by address without Cubby."],
      ["How does my friend install the mods of a modded world?", "They don't. When joining through Cubby, the mods the world needs download automatically and the game opens with the right version."],
      ["What happens when my computer is off?", "The world lives on your computer; friends can join once you open it. While it's closed, the invite page says \"Closed right now\"."],
      ["Can a friend who plays with TLauncher join?", "Yes. Cubby ties each name to the computer of the friend who first joined with it; nobody else can use that name. If you like, the whitelist lets in only names you add."],
      ["Windows shows a warning. Is it safe?", "Cubby isn't code-signed yet, so Windows may say \"unknown publisher\". Click \"More info\" › \"Run anyway\". The source code can be reviewed on GitHub."],
      ["How does Cubby update?", "By itself. New versions download in the background and \"Update ready\" shows in the top bar; one click restarts it."],
      ["Does it run on Mac or Linux?", "For now, only Windows 10 and 11."],
    ],
    dlTitle: "Tonight, it's your turn.",
    notes: "Release notes",
    trust: ["Free", "Updates itself", "No ads", "Open source"],
    dlNote: "If Windows says \"unknown publisher\": More info › Run anyway.",
  },
};

const head = (n: number, size: number) => skinFace(`/heads/preset-${n}.png`, size);
const shot = (id: string, kind = "960") => `/site/modrinth/${id}-${kind}.webp`;

/** Launcher kutularındaki simgeler: kendi çizimimiz (marka logosu değil). */
const LAUNCHER_ICONS = [
  `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="#5b8f3a"/><rect x="3" y="3" width="18" height="7" rx="3" fill="#7cc04f"/><rect x="7" y="13" width="4" height="4" fill="#3d6327"/><rect x="13" y="12" width="3" height="3" fill="#3d6327"/></svg>`,
  `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="#2b3b52"/><path d="M12 5l6 3.5v7L12 19l-6-3.5v-7z" fill="#7aa2ff"/><path d="M12 12l6-3.5M12 12v7M12 12L6 8.5" stroke="#2b3b52" stroke-width="1.6"/></svg>`,
  `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4" fill="#3b2a1e"/><path d="M8 7h8v3h-2.5v8h-3v-8H8z" fill="#f0a040"/></svg>`,
];

/** Penceredeki kenar çubuğu simgeleri (uygulamadakilerin sade hâli). */
const NAV_ICONS = [
  `<svg viewBox="0 0 16 16"><path d="M5 3.5v9l7-4.5z" fill="currentColor" stroke="none"/></svg>`,
  `<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="5.5"/><path d="M10.5 5.5l-1.5 3.5-3.5 1.5 1.5-3.5z"/></svg>`,
  `<svg viewBox="0 0 16 16"><circle cx="6" cy="6" r="2.5"/><path d="M1.5 13.5c.5-2.5 2.3-3.8 4.5-3.8s4 1.3 4.5 3.8M11 3.6a2.4 2.4 0 010 4.8M12.6 10c1 .6 1.6 1.8 1.9 3.5"/></svg>`,
];

function msgHtml(m: Msg, t: (typeof TEXT)["tr"]): string {
  const [n, who, text, me] = m;
  const body = text === "@invite" ? inviteCard(t) : `<p class="b">${e(text)}</p>`;
  return `<div class="m${me ? " me" : ""}">${head(n, 34)}<div><p class="who">${e(who)}</p>${body}</div></div>`;
}

const inviteCard = (t: (typeof TEXT)["tr"]) =>
  `<div class="invite"><img src="/site/kapak.webp" alt="" loading="lazy"><div><b>${e(t.world)}</b><small>${e(t.calls)} · </small><em>● ${e(t.open)}</em><br><small>cubby.quacomes.com/join/K7M2QX</small></div></div>`;

const codeCells = (code: string) => `<div class="code">${[...code].map((c) => `<span>${c}</span>`).join("")}</div>`;

const STYLE = `
html{scroll-behavior:smooth}
main section[id]{scroll-margin-top:80px}
h2.big{font-size:clamp(40px,4.6vw,72px);line-height:1;letter-spacing:-.035em;font-weight:740}
h3.mid{font-size:clamp(28px,2.6vw,40px);line-height:1.05;letter-spacing:-.025em;font-weight:700}
.lead{font-size:19px;max-width:36ch}
.m{display:flex;gap:10px;align-items:flex-end}
.m .face{border-radius:9px}
.who{margin:0 0 3px 4px;font-size:12.5px;color:var(--text-2)}
.b{max-width:440px;padding:10px 14px;border-radius:18px 18px 18px 6px;background:var(--surface-2);font-size:16px}
.m.me{flex-direction:row-reverse}.m.me .who{margin:0 4px 3px 0;text-align:right}
.m.me .b{border-radius:18px 18px 6px 18px;background:#2f4d26}
.typing{display:inline-flex;gap:4px;padding:12px 14px;border-radius:18px;background:var(--surface-2)}
.typing i{width:6px;height:6px;border-radius:3px;background:var(--text-2);animation:dot 1s infinite}
.typing i:nth-child(2){animation-delay:.15s}.typing i:nth-child(3){animation-delay:.3s}
@keyframes dot{50%{opacity:.3;transform:translateY(-2px)}}
.invite{width:300px;max-width:100%;margin-top:6px;border-radius:16px;overflow:hidden;background:var(--surface-2)}
.invite img{width:100%;height:120px;object-fit:cover}
.invite div{padding:10px 14px 12px;font-size:13.5px}.invite b{display:block;font-size:16px}
.invite em{color:var(--accent);font-style:normal;font-weight:600}.invite small{color:var(--text-2)}
.hero{display:grid;grid-template-columns:1.1fr .9fr;gap:64px;align-items:center;min-height:calc(100svh - 68px);padding:0 var(--m) 40px}
.hero h1{font-size:clamp(48px,5.8vw,96px);line-height:.95;letter-spacing:-.04em;font-weight:760}
.hero .lead{margin-top:26px;font-size:21px}
.cta{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:32px}
.meta{margin-top:14px;color:var(--text-2);font-size:14px}
.cue{display:inline-flex;gap:8px;margin-top:40px;color:var(--text-2);font-size:15px}.cue:hover{color:var(--text)}
.livechat{display:flex;flex-direction:column;gap:12px;height:520px;padding:18px;border-radius:28px;background:var(--surface);overflow:hidden}
.livechat .hdr{display:flex;gap:12px;align-items:center;padding-bottom:8px}
.livechat .hdr b{font-size:15px}.livechat .hdr span{font-size:13px;color:var(--text-2)}
.avs{display:flex}.avs .face{margin-left:-6px;border-radius:8px;box-shadow:0 0 0 3px var(--surface)}.avs .face:first-child{margin-left:0}
.feed{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:flex-end;gap:10px;overflow:hidden;transition:opacity .5s}
.pop{animation:pop .45s cubic-bezier(.2,.8,.2,1) both}@keyframes pop{from{opacity:0;transform:translateY(12px)}}
.story{position:relative}
.sky{position:sticky;top:0;z-index:0;height:100svh;margin-bottom:-100svh;overflow:hidden}
.sky img{width:100%;height:100%;object-fit:cover;filter:blur(8px) saturate(.85);transform:scale(1.08)}
.sky::after{content:"";position:absolute;inset:0;background:rgb(14,16,26);opacity:var(--night,.6);transition:opacity .8s}
.story-head{position:relative;z-index:1;padding:18vh var(--m) 6vh}
.story-head .lead{margin-top:18px}
.story-in{position:relative;z-index:1;display:grid;grid-template-columns:minmax(0,520px) 1fr;gap:64px;padding:0 var(--m)}
.clock{position:sticky;top:84px;z-index:3;display:inline-flex;align-self:flex-start;gap:10px;align-items:baseline;margin-bottom:20px;padding:10px 18px;border-radius:999px;background:rgba(20,20,20,.8);backdrop-filter:blur(16px);font-size:20px;font-weight:700}
.clock span{font-size:14px;font-weight:500;color:var(--text-2)}
.beats{display:flex;flex-direction:column}
.beat{min-height:82vh;display:flex;flex-direction:column;justify-content:center;gap:12px}
.beat .when{display:none;color:var(--text-2);font-size:14px;font-weight:600}
.beat .m{opacity:0;transform:translateY(16px);transition:opacity .45s,transform .45s cubic-bezier(.2,.8,.2,1)}
.beat.seen .m{opacity:1;transform:none}
.beat.seen .m:nth-of-type(2){transition-delay:.35s}.beat.seen .m:nth-of-type(3){transition-delay:.7s}
.beat .b{background:rgba(51,51,51,.92);backdrop-filter:blur(10px)}
.beat .m.me .b{background:rgba(47,77,38,.95)}
.beat .note{max-width:40ch;margin:4px 0 0 44px;color:rgba(255,255,255,.78);font-size:15px}
.screen-pin{position:sticky;top:140px;height:calc(100svh - 180px);display:flex;align-items:center}
[data-ui]{font-size:13px;line-height:1.4}
.win{position:relative;width:100%;aspect-ratio:1200/740;overflow:hidden;border-radius:14px;background:#181818;box-shadow:0 40px 100px rgba(0,0,0,.55)}
.win .tb{position:absolute;inset:0 0 auto;z-index:3;display:flex;justify-content:flex-end;gap:20px;align-items:center;height:30px;padding:0 16px}
.win .tb svg{width:10px;height:10px;fill:none;stroke:var(--text-3);stroke-width:1.1}
.side .it svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}
.win .side{position:absolute;inset:0 auto 0 0;z-index:2;display:flex;flex-direction:column;gap:2px;width:200px;padding:14px 10px;background:rgba(24,24,24,.72);backdrop-filter:blur(18px)}
.side .brand{display:flex;align-items:center;gap:8px;padding:2px 8px 12px;font-size:14px;font-weight:700}.side .brand svg{width:18px;height:18px}
.side .it{display:flex;align-items:center;gap:10px;height:34px;padding:0 10px;border-radius:10px;color:var(--text-2);font-weight:500}
.side .it.on{background:var(--hover);color:var(--text)}
.side .it .badge{min-width:18px;height:18px;margin-left:auto;border-radius:9px;background:#e5484d;color:#fff;font-size:11px;display:grid;place-items:center}
.side h4{margin:14px 10px 6px;color:var(--text-3);font-size:10.5px;font-weight:600;letter-spacing:.04em}
.side .w{display:flex;gap:10px;align-items:center;padding:6px 8px;border-radius:10px}.side .w.on{background:var(--hover)}
.side .th{position:relative;flex:none;width:30px;height:30px;border-radius:8px;overflow:hidden;background:var(--surface-3)}
.side .th img{width:100%;height:100%;object-fit:cover}
.side .th i{position:absolute;right:2px;bottom:2px;width:8px;height:8px;border-radius:4px;background:var(--accent);box-shadow:0 0 0 2px #1c1c1c}
.side .w b{display:block;font-size:12.5px;font-weight:600}.side .w span{color:var(--text-2);font-size:11.5px}
.side .foot2{display:flex;gap:10px;align-items:center;margin-top:auto;padding:8px}.side .foot2 b{display:block;font-size:12.5px}.side .foot2 span{color:var(--text-2);font-size:11px}
.win .main{position:absolute;inset:0 0 0 200px;display:flex;flex-direction:column;padding:46px 30px 26px}
.win .cover{position:absolute;inset:0}.win .cover img{width:100%;height:100%;object-fit:cover}
.win .cover::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(20,20,20,.85),rgba(20,20,20,.25) 70%),linear-gradient(0deg,rgba(20,20,20,.8),transparent 50%)}
.tools{position:relative;display:flex;flex-wrap:wrap;gap:8px}
.tool{display:inline-flex;align-items:center;height:32px;padding:0 13px;border-radius:999px;background:var(--glass);backdrop-filter:blur(18px);font-weight:500;transition:background .3s,color .3s}
.win[data-s="invite"] .t-inv,.win[data-s="boost"] .t-world{background:#fff;color:#151515}
.hero-w{position:relative;margin-top:auto}.hero-w small{color:var(--text-2)}
.hero-w h3{margin:6px 0 8px;font-size:40px;line-height:1.05;letter-spacing:-.02em;font-weight:700}
.state{display:inline-flex;gap:8px;color:var(--text-2)}.state b{color:var(--accent)}
.go{display:inline-flex;align-items:center;height:46px;margin-top:18px;padding:0 30px;border-radius:999px;background:#fff;color:#151515;font-size:15px;font-weight:700}
.st{position:absolute;z-index:4;opacity:0;transform:translateY(12px);transition:opacity .45s,transform .45s cubic-bezier(.2,.8,.2,1);pointer-events:none}
.win[data-s="setup"] .st-setup,.win[data-s="invite"] .st-invite,.win[data-s="launch"] .st-launch,.win[data-s="disc"] .st-disc,.win[data-s="boost"] .st-boost,.win[data-s="next"] .st-next{opacity:1;transform:none}
.panel{padding:18px;border-radius:20px;background:rgba(43,43,43,.95);backdrop-filter:blur(18px);box-shadow:var(--shadow-pop)}
.panel h5{margin:0 0 4px;font-size:15px}.panel p{margin-bottom:12px;color:var(--text-2);font-size:12.5px}
.st-setup,.st-invite,.st-launch,.st-boost{right:24px;top:64px;width:300px}
.st-next{right:24px;top:40px;width:320px}
.prog{height:6px;border-radius:3px;background:var(--surface-3);overflow:hidden}.prog i{display:block;width:0;height:100%;background:var(--accent);transition:width 2.4s ease}
.win[data-s="setup"] .prog i{width:100%}
.steps{display:grid;gap:6px;margin-top:12px;font-size:12.5px}.steps span::before{content:"✓ ";color:var(--accent)}
.code{display:flex;gap:6px}.code span{display:grid;place-items:center;width:34px;height:42px;border-radius:10px;background:var(--surface-2);font-size:18px;font-weight:700}
.lch{display:grid;gap:6px}.lch div{display:flex;justify-content:space-between;padding:9px 12px;border-radius:12px;background:var(--surface-3);font-size:13px}.lch div.on{background:#fff;color:#151515;font-weight:600}
.st-disc{inset:46px 24px 24px 224px;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;align-content:start}
.st-disc div{border-radius:14px;overflow:hidden;background:rgba(43,43,43,.95);font-size:12px}.st-disc img{width:100%;height:86px;object-fit:cover}
.st-disc p{padding:8px 10px}.st-disc b{display:block;font-size:13px}
.st-disc .add{display:inline-block;margin-top:6px;padding:3px 10px;border-radius:999px;background:#fff;color:#151515;font-weight:600}
.mods{display:grid;gap:6px;font-size:13px}.mods div{display:flex;justify-content:space-between}.mods i{color:var(--accent);font-style:normal}
.toast{display:flex;gap:12px;align-items:center}.toast b{display:block;font-size:14px}.toast span{color:var(--text-2);font-size:12.5px}
.story-end{position:relative;z-index:1;padding:10vh var(--m) 16vh}
.features{position:relative;z-index:2;padding:18vh var(--m) 0;background:var(--bg)}
.features>h2{max-width:14ch}.features>.lead{margin-top:20px}
.quote{display:inline-flex;gap:8px;align-items:center;margin-bottom:18px}.quote .face{border-radius:7px}
.quote span:last-child{padding:7px 12px;border-radius:14px 14px 14px 4px;background:var(--surface-2);color:var(--text-2);font-size:14px}
.f{display:grid;gap:56px;align-items:center;margin-top:18vh}
.f p.t{max-width:38ch;margin-top:16px;font-size:18px}
.f ul{display:grid;gap:10px;margin-top:20px;padding:0;list-style:none;font-size:16.5px}
.f li{display:flex;gap:10px}.f li::before{content:"";flex:none;width:8px;height:8px;margin-top:9px;border-radius:4px;background:var(--accent)}
.f-disc{grid-template-columns:1fr 1.4fr}
.shots{display:grid;grid-template-columns:1.3fr 1fr 1fr;grid-template-rows:200px 200px;gap:10px}
.shots figure{position:relative;border-radius:18px;overflow:hidden}.shots figure:first-child{grid-row:span 2}
.shots img{width:100%;height:100%;object-fit:cover}
.shots figcaption{position:absolute;left:12px;bottom:10px;padding:4px 10px;border-radius:999px;background:rgba(0,0,0,.55);font-size:13px;font-weight:600}
.f-launch{grid-template-columns:1.2fr 1fr}
.launchers{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
.launchers div{display:flex;flex-direction:column;min-height:220px;padding:22px;border-radius:22px;background:var(--surface)}
.launchers svg{width:44px;height:44px;margin-bottom:18px}
.launchers b{font-size:19px}.launchers span{margin-top:auto;color:var(--text-2);font-size:14.5px}
.f-boost{grid-template-columns:1fr 1fr;padding:56px;border-radius:32px;background:var(--surface)}
.num{color:var(--accent);font-size:clamp(110px,14vw,220px);line-height:.85;letter-spacing:-.06em;font-weight:780}
.num small{display:block;margin-top:28px;color:var(--text);font-size:20px;line-height:1.3;letter-spacing:0;font-weight:600}
.f-players{grid-template-columns:1.2fr 1fr}
.plist{padding:10px;border-radius:24px;background:var(--surface)}
.plist .r{display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:14px}
.plist .r:nth-child(odd){background:rgba(255,255,255,.03)}
.plist b{font-size:15px}.plist small{display:block;color:var(--text-2);font-size:13px}
.plist .tag{margin-left:auto;padding:4px 10px;border-radius:999px;background:var(--surface-3);font-size:12.5px;white-space:nowrap}
.plist .tag.on{background:rgba(108,192,74,.18);color:var(--accent)}.plist .tag.ban{background:var(--danger-soft);color:var(--danger)}
.f-friends{grid-template-columns:1fr 1.2fr}
.prof{position:relative;border-radius:28px;overflow:hidden;background:var(--surface)}
.prof .cov{height:150px}.prof .cov img{width:100%;height:100%;object-fit:cover}
.prof .body{padding:0 24px 24px}.prof .body>.face{margin-top:-44px;border-radius:22px;box-shadow:0 0 0 6px var(--surface)}
.prof h4{margin-top:12px;font-size:24px;letter-spacing:-.01em}.prof .h{color:var(--text-2)}
.prof .row{display:flex;flex-wrap:wrap;gap:10px;margin-top:18px}
.prof .w{display:flex;gap:10px;align-items:center;padding:8px 12px 8px 8px;border-radius:14px;background:var(--surface-2);font-size:13.5px}
.prof .w img{width:40px;height:40px;border-radius:10px;object-fit:cover}.prof .w em{display:block;color:var(--accent);font-style:normal;font-size:12.5px}
.prof .w em.off{color:var(--text-2)}
.join.features,.faq.features{padding-top:0}
.join{display:grid;grid-template-columns:1fr 1fr;gap:56px;align-items:center;margin-top:22vh}
.join .lead{margin-top:18px}
.jform{display:flex;gap:10px}
.jform input{flex:1;min-width:0;height:72px;padding:0 20px;border:0;border-radius:18px;background:var(--surface);color:var(--text);font:inherit;font-size:30px;font-weight:700;letter-spacing:.12em;text-transform:uppercase}
.jform .btn{height:72px;padding:0 28px}
.cells{display:none}
.jform.js{display:block}.jform.js .btn{display:none}
.jform.js .cells{position:relative;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));align-items:start;gap:10px;cursor:text}
.jform.js .cells input{position:absolute;inset:0;width:100%;height:100%;opacity:0}
.cells span{display:grid;place-items:center;aspect-ratio:4/5;border-radius:18px;background:var(--surface);font-size:clamp(30px,3vw,46px);font-weight:700}
.cells span.f{background:var(--surface-2)}.cells span.c{box-shadow:inset 0 0 0 2px var(--accent)}
.jform.shake{animation:shake .35s}@keyframes shake{25%{transform:translateX(-6px)}75%{transform:translateX(6px)}}
.jmsg{min-height:22px;margin-top:12px;color:var(--text-2);font-size:14.5px}.jmsg.err{color:var(--danger)}
.try{margin-top:4px;color:var(--text-2);font-size:14.5px}
.try button{padding:0;border:0;background:none;color:var(--text);font-weight:600;text-decoration:underline;cursor:pointer}
.found{display:flex;gap:16px;align-items:center;margin-top:16px;padding:12px;border-radius:20px;background:var(--surface);animation:pop .4s cubic-bezier(.2,.8,.2,1) both}
.found[hidden]{display:none}
.fimg{flex:none;align-self:stretch;width:120px;min-height:84px;border-radius:12px;background:var(--surface-3) center/cover}
.fb{flex:1;min-width:0}.fhost{color:var(--text-2);font-size:13.5px}.fname{display:block;font-size:19px;font-weight:700}
.ftech,.fmods{color:var(--text-2);font-size:13.5px}
.fprofile{display:inline-flex;gap:6px;align-items:center;margin-top:4px;color:var(--text-2);font-size:13px}.fprofile[hidden]{display:none}
.fstatus{display:flex;gap:8px;align-items:center;margin-top:4px;font-size:14px;font-weight:500}.fstatus[hidden]{display:none}
.fstatus .dot{width:8px;height:8px;border-radius:50%;background:var(--text-3)}.fstatus.open .dot{background:var(--accent)}.fstatus.closed{color:var(--text-2)}
.fact{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}.fact[hidden]{display:none}
.falert{display:none;margin-top:10px;padding:8px 12px;border-radius:12px;background:var(--warning-soft);color:var(--warning);font-size:13.5px}
.found.missing .falert{display:block}
.faq{display:grid;grid-template-columns:1fr 1.6fr;gap:56px;align-items:start;margin-top:22vh}
.faq .lead{margin-top:18px}.faq .lead a{color:var(--text);text-decoration:underline}
.qs{display:grid;gap:8px}
.qs details{padding:18px 22px;border-radius:18px;background:var(--surface)}
.qs summary{display:flex;justify-content:space-between;gap:16px;font-size:18px;font-weight:600;list-style:none;cursor:pointer}
.qs summary::-webkit-details-marker{display:none}
.qs summary::after{content:"+";color:var(--text-2);font-weight:400}.qs details[open] summary::after{content:"–"}
.qs details p{max-width:60ch;margin-top:10px;color:var(--text-2)}
.dl{position:relative;display:flex;align-items:flex-end;min-height:70vh;margin:22vh var(--m) 0;border-radius:32px;overflow:hidden}
.dl>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.dl::after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,rgba(16,16,16,.9),rgba(16,16,16,.15) 70%)}
.dl .in{position:relative;z-index:1;padding:56px}
.dl h2{font-size:clamp(48px,6vw,100px);line-height:.95;letter-spacing:-.04em;font-weight:760}
.trust{display:flex;flex-wrap:wrap;gap:8px 22px;margin-top:16px;padding:0;list-style:none;color:rgba(255,255,255,.85);font-size:15px}
.dlnote{margin-top:10px;color:rgba(255,255,255,.65);font-size:14px}
@media (max-width:1100px){.hero{grid-template-columns:1fr;gap:40px;padding-top:40px}.livechat{height:440px}
.f-disc,.f-launch,.f-boost,.f-players,.f-friends,.join,.faq{grid-template-columns:1fr;gap:32px}
.f-launch>div:first-child,.f-friends>div:first-child{order:2}}
@media (max-width:900px){
.story-in{grid-template-columns:1fr;gap:0}
.screen-pin{order:-1;position:sticky;top:68px;z-index:4;height:auto;padding:10px 0}
.win .side{display:none}.win .main{inset:0;padding:38px 16px 14px}.hero-w h3{font-size:24px}.go{height:34px;margin-top:10px;padding:0 18px;font-size:13px}
.st-setup,.st-invite,.st-launch,.st-boost,.st-next{right:12px;top:40px;width:min(260px,70%);transform-origin:top right}
.panel{padding:12px}.st-disc{inset:40px 12px 12px 12px}.st-disc img{height:56px}
.clock{display:none}.beat{min-height:70vh}.beat .when{display:block}
.f-boost{padding:28px}.launchers{grid-template-columns:1fr}.launchers div{min-height:0}
.shots{grid-template-columns:1fr 1fr;grid-template-rows:180px 140px}.shots figure:first-child{grid-column:span 2;grid-row:auto}.shots figure:nth-child(n+4){display:none}
.dl .in{padding:28px}.f{margin-top:12vh}.join,.faq{margin-top:14vh}.dl{margin-top:14vh}}
@media (max-width:520px){.hero h1{font-size:39px}.hero .lead{font-size:18px}.cta .btn{width:100%}.livechat{height:400px}.b{font-size:15px}
.jform.js .cells{gap:6px}.cells span{border-radius:12px}.found{flex-direction:column;align-items:stretch}.fimg{width:100%;height:120px}}
`;

/**
 * Sayfanın betiği: ilk ekrandaki sohbet kendi kendine yazılır (hareket azaltılmışsa hepsi hemen
 * görünür); hikâyedeki her an pencereyi, saati ve gökyüzünü değiştirir; Katıl kodu `/api/peek`'te
 * arar; üst çubuk görünen bölümü işaretler.
 */
const SCRIPT = String.raw`(()=>{
const D=JSON.parse(document.getElementById("stext").textContent);
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const reduce=matchMedia("(prefers-reduced-motion: reduce)").matches;
const esc=(s)=>String(s).replace(/[&<>"']/g,(c)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
const face=(n,s)=>{const bg="background-image:url('/heads/preset-"+n+".png')";return '<span class="face" style="width:'+s+'px;height:'+s+'px"><i style="'+bg+'"></i><i style="'+bg+'"></i></span>';};
const feed=$("#feed");
if(feed){
  const card=$("#invite-tpl").innerHTML;
  const bubble=(m)=>'<div><p class="who">'+esc(m[1])+"</p>"+(m[2]==="@invite"?card:'<p class="b">'+esc(m[2])+"</p>")+"</div>";
  if(reduce){feed.innerHTML=D.chat.map((m)=>'<div class="m'+(m[3]?" me":"")+'">'+face(m[0],34)+bubble(m)+"</div>").join("");}
  else{
    let i=0;
    const next=()=>{
      if(i>=D.chat.length){setTimeout(()=>{feed.style.opacity=0;setTimeout(()=>{feed.innerHTML="";feed.style.opacity=1;i=0;next();},600);},4000);return;}
      const m=D.chat[i++],el=document.createElement("div");
      el.className="m"+(m[3]?" me":"");el.innerHTML=face(m[0],34)+'<span class="typing"><i></i><i></i><i></i></span>';
      feed.append(el);
      setTimeout(()=>{el.innerHTML=face(m[0],34)+bubble(m);el.classList.add("pop");setTimeout(next,900);},900);
    };
    setTimeout(next,500);
  }
}
const win=$("#win"),clock=$("#clock"),story=$(".story");
if(win){
  const io=new IntersectionObserver((es)=>es.forEach((e)=>{
    if(!e.isIntersecting)return;
    const b=e.target;b.classList.add("seen");
    win.dataset.s=b.dataset.s;
    clock.firstChild.nodeValue=b.dataset.t+" ";$("#clock-sub").textContent=b.dataset.sub;
    story.style.setProperty("--night",b.dataset.n);
    $("#pcount").textContent=D.counts[b.dataset.s];
  }),{rootMargin:"-40% 0px -40% 0px"});
  $$(".beat").forEach((b)=>io.observe(b));
}
const links=$$(".bar .links a");
const nav=new IntersectionObserver((es)=>es.forEach((e)=>{if(e.isIntersecting)links.forEach((a)=>a.toggleAttribute("aria-current",a.dataset.s===e.target.id));}),{rootMargin:"-45% 0px -50% 0px"});
$$("main section[id]").forEach((s)=>nav.observe(s));
const root=$("#join");if(!root)return;
const T=D.join,A="23456789ABCDEFGHJKMNPQRSTUVWXYZ",q=(s)=>root.querySelector(s);
const form=q(".jform"),input=q("#jcode"),cells=$$(".cells span",root),msg=q(".jmsg"),found=q(".found"),fimg=q(".fimg"),fact=q(".fact");
form.classList.add("js");input.removeAttribute("maxlength");
let code="",seq=0,shown="",demo=0;
const say=(k,err)=>{msg.textContent=k?T[k]:"";msg.classList.toggle("err",!!err);};
const shake=()=>{form.classList.remove("shake");void form.offsetWidth;form.classList.add("shake");};
const copy=(t)=>navigator.clipboard&&navigator.clipboard.writeText(t).catch(()=>{});
const fmt=(c)=>c.slice(0,3)+"-"+c.slice(3);
const render=()=>{const f=document.activeElement===input;cells.forEach((c,i)=>{c.textContent=code[i]||"";c.classList.toggle("f",!!code[i]);c.classList.toggle("c",f&&i===Math.min(code.length,5));});};
const hide=()=>{shown="";found.hidden=true;};
input.addEventListener("input",()=>{
  clearInterval(demo);
  const v=input.value,m=/(?:join\/|[?&]c(?:ode)?=)([A-Za-z0-9-]{6,8})/i.exec(v);
  const raw=(m?m[1]:v).toUpperCase().replace(/[\s-]/g,"");
  const clean=[...raw].filter((c)=>A.includes(c)).join("").slice(0,6);
  const dropped=!m&&[...raw].some((c)=>!A.includes(c));
  input.value=clean;const same=clean===code;code=clean;render();
  if(dropped){say("badChar",true);shake();}else if(!same)say("");
  if(code.length===6){if(!same||!shown)look(code);}else{seq++;hide();}
});
input.addEventListener("focus",render);input.addEventListener("blur",render);
form.addEventListener("submit",(e)=>{e.preventDefault();if(code.length===6)look(code);else{shake();input.focus();}});
async function look(c){
  const my=++seq;say("checking");
  let r;
  try{const [res]=await Promise.all([fetch("/api/peek?code="+c,{headers:{accept:"application/json"}}),new Promise((ok)=>setTimeout(ok,400))]);r=res.ok?await res.json():{err:res.status};}
  catch(e){r={err:0};}
  if(my!==seq)return;
  if(r.err!==undefined){shake();say(r.err===404?"notFound":r.err===429?"tooMany":"offline",true);hide();return;}
  say("found");fill(c,r.invite,false);
}
function fill(c,v,sample){
  shown=c;
  q(".fhost").textContent=v.host?T.hostInvites.replace("{host}",v.host):T.eyebrow;
  q(".fname").textContent=v.world;q(".ftech").textContent=v.tech;
  const pr=q(".fprofile"),hp=v.hostProfile;pr.hidden=!hp;
  if(hp){pr.href="/@"+hp.handle;pr.lastChild.textContent=hp.name+" · @"+hp.handle;$$("i",pr).forEach((i)=>i.style.backgroundImage='url("'+hp.avatar+'")');}
  const st=q(".fstatus"),line=v.line&&v.line[document.documentElement.lang==="en"?"en":"tr"];st.hidden=!line;
  if(line){st.className="fstatus "+line.state;st.lastChild.textContent=line.text;}
  const mods=q(".fmods");mods.hidden=!(v.mods>0);mods.textContent=v.mods>0?T.mods.replace("{n}",v.mods):"";
  fact.hidden=sample;q("#jopen").href="cubby://join?c="+c;q("#jpage").href="/join/"+c;found.classList.remove("missing");
  fimg.style.backgroundImage="";
  if(v.cover){const im=new Image();im.onload=()=>{if(shown===c)fimg.style.backgroundImage='url("'+v.cover+'")';};im.src=v.cover;}
  found.hidden=false;
}
q(".try button").addEventListener("click",()=>{
  clearInterval(demo);seq++;hide();code="";input.value="";render();
  const s="K7M2QX";let k=0;
  demo=setInterval(()=>{code+=s[k++];input.value=code;render();if(k===s.length){clearInterval(demo);say("sample");fill(s,T.sampleInvite,true);}},reduce?0:110);
});
let tm;const stop=()=>clearTimeout(tm);
q("#jopen").addEventListener("click",()=>{copy(fmt(code));stop();tm=setTimeout(()=>{if(!document.hidden&&document.hasFocus())found.classList.add("missing");},1600);});
addEventListener("blur",stop);document.addEventListener("visibilitychange",()=>document.hidden&&stop());
render();
})();`;

export function sitePage(lang: Lang, origin: string, release: LatestRelease | null, nonce: string, user: HeaderUser = null): string {
  const t = TEXT[lang];
  const w = t.win;
  const it = INVITE[lang];
  const quote = (n: number, text: string) => `<div class="quote">${head(n, 26)}<span>${e(text)}</span></div>`;
  const points = (list: string[]) => `<ul>${list.map((p) => `<li>${e(p)}</li>`).join("")}</ul>`;
  const beats = t.beats
    .map(
      (b) =>
        `<div class="beat" data-s="${b.s}" data-t="${e(b.t)}" data-sub="${e(b.sub)}" data-n="${b.n}"><p class="when">${e(b.t)} · ${e(b.sub)}</p>${b.msgs
          .map((m) => msgHtml(m, t))
          .join("")}${b.note ? `<p class="note">${e(b.note)}</p>` : ""}</div>`,
    )
    .join("\n");
  const sampleInvite = {
    world: t.world,
    host: "Fırat",
    tech: t.j.sampleTech,
    cover: "/site/kapak.webp",
    mods: 12,
    line: { [lang]: { state: "open", text: t.j.sampleLine } },
  };
  const data = {
    chat: t.chat,
    counts: w.counts,
    join: {
      ...t.j,
      tooMany: it.tooMany,
      eyebrow: it.eyebrow,
      hostInvites: it.hostInvites("{host}"),
      mods: it.modsNote(999).replace("999", "{n}"),
      sampleInvite,
    },
  };
  const shaders: [string, string][] = [
    ["photon", "Photon"],
    ["bliss", "Bliss"],
    ["solas", "Solas"],
    ["bsl", "BSL"],
    ["comp-unbound", "Complementary"],
  ];

  const body = `<main>
<section class="hero">
<div>
<h1>${e(t.heroTitle)}</h1>
<p class="lead">${e(t.heroLead)}</p>
<div class="cta"><a class="btn" href="${DOWNLOAD_PATH}">${e(t.download)}</a><a class="btn ghost" href="#join">${e(t.haveCode)}</a></div>
<p class="meta">${e(t.meta(release))}</p>
<a class="cue" href="#how">↓ ${e(t.cue)}</a>
</div>
<div class="livechat" data-ui>
<div class="hdr"><div class="avs">${[0, 2, 4, 6].map((n) => head(n, 28)).join("")}</div><div><b>${e(t.group)}</b><br><span>Fırat, Ali, Zeynep, Mert</span></div></div>
<div class="feed" id="feed" aria-live="off">${t.chat
    .slice(0, 4)
    .map((m) => msgHtml(m, t))
    .join("")}</div>
<template id="invite-tpl">${inviteCard(t)}</template>
</div>
</section>

<section class="story" id="how">
<div class="sky"><img src="/site/kapak.webp" alt="" loading="lazy"></div>
<div class="story-head"><h2 class="big">${e(t.storyTitle)}</h2><p class="lead">${e(t.storyLead)}</p></div>
<div class="story-in">
<div class="beats">
<div class="clock" id="clock">${e(t.beats[0].t)} <span id="clock-sub">${e(t.beats[0].sub)}</span></div>
${beats}
</div>
<div class="screen-pin" aria-hidden="true">
<div class="win" data-ui data-s="none" id="win">
<div class="tb"><svg viewBox="0 0 10 10"><path d="M1 5h8"/></svg><svg viewBox="0 0 10 10"><rect x="1.5" y="1.5" width="7" height="7"/></svg><svg viewBox="0 0 10 10"><path d="M1.5 1.5l7 7M8.5 1.5l-7 7"/></svg></div>
<div class="side">
<div class="brand">${LOGO}Cubby</div>
<div class="it on">${NAV_ICONS[0]}${e(w.play)}</div><div class="it">${NAV_ICONS[1]}${e(w.discover)}</div><div class="it">${NAV_ICONS[2]}${e(w.friends)} <span class="badge">2</span></div>
<h4>${e(w.myWorlds)}</h4>
<div class="w on"><div class="th"><img src="/site/kapak.webp" alt="" loading="lazy"><i></i></div><div><b>${e(t.world)}</b><span>${e(w.wsub)}</span></div></div>
<div class="w"><div class="th"><img src="${shot("bsl", "400")}" alt="" loading="lazy"></div><div><b>${e(w.world2)}</b><span>${e(w.w2sub)}</span></div></div>
<div class="foot2">${head(0, 28)}<div><b>Fırat</b><span>@firat</span></div></div>
</div>
<div class="main">
<div class="cover"><img src="/site/kapak.webp" alt="" loading="lazy"></div>
<div class="tools"><span class="tool">${e(w.tools[0])}</span><span class="tool t-world">${e(w.tools[1])}</span><span class="tool t-inv">${e(w.tools[2])}</span><span class="tool">${e(w.tools[3])}</span></div>
<div class="hero-w"><small>${e(w.kind)}</small><h3>${e(t.world)}</h3><div class="state"><b>● ${e(t.open)}</b> <span id="pcount">${e(w.counts.none)}</span></div><span class="go">${e(w.play)}</span></div>
<div class="st st-setup panel"><h5>${e(w.setupTitle)}</h5><p>${e(w.setupText)}</p><div class="prog"><i></i></div><div class="steps">${w.setupSteps.map((s) => `<span>${e(s)}</span>`).join("")}</div></div>
<div class="st st-invite panel"><h5>${e(w.inviteTitle)}</h5><p>${e(w.inviteText)}</p>${codeCells("K7M2QX")}</div>
<div class="st st-launch panel"><h5>${e(w.launchTitle)}</h5><p>${e(w.launchText)}</p><div class="lch"><div>Minecraft Launcher</div><div>Prism Launcher</div><div class="on">TLauncher <span>${e(w.picked)}</span></div></div></div>
<div class="st st-disc">${(
    [
      ["photon", "Photon", w.installed],
      ["bliss", "Bliss", w.install],
      ["solas", "Solas", w.install],
    ] as const
  )
    .map(([id, name, act]) => `<div><img src="${shot(id)}" alt="" loading="lazy"><p><b>${name}</b>${e(w.shader)} <span class="add">${e(act)}</span></p></div>`)
    .join("")}</div>
<div class="st st-boost panel"><h5>${e(w.boostTitle)}</h5><p>${e(w.boostText)}</p><div class="mods">${["Lithium", "C2ME", "FerriteCore", "ModernFix"].map((m) => `<div>${m} <i>${e(w.on)}</i></div>`).join("")}</div></div>
<div class="st st-next panel"><div class="toast">${head(0, 38)}<div><b>${e(w.toastTitle)}</b><span>${e(w.toastSub)}</span></div></div></div>
</div>
</div>
</div>
</div>
<div class="story-end"><h3 class="mid">${e(t.storyEnd)}</h3></div>
</section>

<section class="features" id="features">
<h2 class="big">${e(t.featuresTitle)}</h2>
<p class="lead muted">${e(t.featuresLead)}</p>

<div class="f f-disc">
<div>${quote(6, t.disc.quote)}<h3 class="mid">${e(t.disc.title)}</h3><p class="t">${e(t.disc.text)}</p>${points(t.disc.points)}</div>
<div class="shots">${shaders.map(([id, name]) => `<figure><img src="${shot(id)}" alt="${e(name)}" loading="lazy"><figcaption>${e(name)}</figcaption></figure>`).join("")}</div>
</div>

<div class="f f-launch">
<div class="launchers">${t.launch.list.map(([name, text], i) => `<div>${LAUNCHER_ICONS[i]}<b>${e(name)}</b><span>${e(text)}</span></div>`).join("")}</div>
<div>${quote(4, t.launch.quote)}<h3 class="mid">${e(t.launch.title)}</h3><p class="t">${e(t.launch.text)}</p></div>
</div>

<div class="f f-boost">
<div class="num">${e(t.boost.num)}<small>${e(t.boost.numSub)}</small></div>
<div>${quote(2, t.boost.quote)}<h3 class="mid">${e(t.boost.title)}</h3><p class="t">${e(t.boost.text)}</p>${points(t.boost.points)}</div>
</div>

<div class="f f-players">
<div><h3 class="mid">${e(t.players.title)}</h3><p class="t">${e(t.players.text)}</p>${points(t.players.points)}</div>
<div class="plist" data-ui>${t.players.rows
    .map(([n, name, sub, tag, cls]) => `<div class="r">${head(n, 36)}<div><b>${e(name)}</b><small>${e(sub)}</small></div><span class="tag${cls ? ` ${cls}` : ""}">${e(tag)}</span></div>`)
    .join("")}</div>
</div>

<div class="f f-friends">
<div class="prof" data-ui>
<div class="cov"><img src="/site/kapak.webp" alt="" loading="lazy"></div>
<div class="body">${head(0, 88)}<h4>Fırat</h4><span class="h">${e(t.friends.count)}</span>
<div class="row"><div class="w"><img src="/site/kapak.webp" alt="" loading="lazy"><div>${e(t.world)}<em>● ${e(t.friends.openPlayers)}</em></div></div><div class="w"><img src="${shot("bsl", "400")}" alt="" loading="lazy"><div>${e(w.world2)}<em class="off">${e(t.friends.closed)}</em></div></div></div>
<div class="row"><span class="btn sm">${e(t.friends.add)}</span><span class="btn sm ghost">${e(t.friends.share)}</span></div>
</div>
</div>
<div>${quote(4, t.friends.quote)}<h3 class="mid">${e(t.friends.title)}</h3><p class="t">${e(t.friends.text)}</p>${points(t.friends.points)}</div>
</div>
</section>

<section class="join features" id="join">
<div><h2 class="big">${e(t.joinTitle)}</h2><p class="lead">${e(t.joinLead)}</p></div>
<div data-ui>
<form class="jform" action="/join" method="get" autocomplete="off">
<label class="cells" for="jcode"><span></span><span></span><span></span><span></span><span></span><span></span>
<input id="jcode" name="code" maxlength="40" inputmode="text" autocapitalize="characters" spellcheck="false" enterkeyhint="go" placeholder="K7M-2QX" aria-label="${e(it.codeLabel)}" aria-describedby="jmsg"></label>
<button class="btn" type="submit">${e(t.find)}</button>
</form>
<p class="jmsg" id="jmsg" role="status" aria-live="polite"></p>
<p class="try">${e(t.tryText[0])}<button type="button">${e(t.tryText[1])}</button>${e(t.tryText[2])}</p>
<div class="found" hidden>
<div class="fimg"></div>
<div class="fb">
<p class="fhost"></p><b class="fname"></b><p class="ftech"></p>
<a class="fprofile" hidden><span class="face" style="width:20px;height:20px"><i></i><i></i></span><span></span></a>
<p class="fstatus" hidden><span class="dot"></span><span></span></p>
<p class="fmods" hidden></p>
<div class="fact"><a class="btn sm" id="jopen" href="#">${e(it.open)}</a><a class="btn sm ghost" id="jpage" href="#">${e(t.invitePage)}</a></div>
<p class="falert">${e(it.notDetected)}</p>
</div>
</div>
</div>
</section>

<section class="faq features" id="faq">
<div><h2 class="big">${e(t.faqTitle)}</h2><p class="lead muted">${e(t.faqLead[0])}<a href="mailto:${CONTACT}">${CONTACT}</a>${e(t.faqLead[1])}</p></div>
<div class="qs">${t.faq.map(([q, a], i) => `<details${i === 0 ? " open" : ""}><summary>${e(q)}</summary><p>${e(a)}</p></details>`).join("")}</div>
</section>

<section class="dl" id="download">
<img src="${shot("photon")}" alt="" loading="lazy">
<div class="in">
<h2>${e(t.dlTitle)}</h2>
<div class="cta"><a class="btn" href="${DOWNLOAD_PATH}">${e(t.download)}</a><a class="btn ghost" href="${RELEASES_URL}" rel="noopener">${e(t.notes)}</a></div>
<ul class="trust">${t.trust.map((s) => `<li>${e(s)}</li>`).join("")}</ul>
<p class="dlnote">${e(t.meta(release))} · ${e(t.dlNote)}</p>
</div>
</section>
</main>
<script type="application/json" id="stext">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;

  return documentHtml(
    {
      lang,
      head: { title: t.title, desc: t.desc, url: `${origin}/`, image: `${origin}/site/kapak.webp`, large: true },
      path: "/",
      header: { onHome: true, user },
      style: STYLE,
      script: { nonce, code: SCRIPT },
    },
    body,
  );
}
