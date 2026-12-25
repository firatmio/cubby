/**
 * Cubby Discord botunun komut tanımları, metinleri ve kartları (Discord Components V2). Yalnız veri
 * üretir; istekleri `discord.ts` karşılar, komutları `scripts/discord-commands.ts` kaydeder.
 */

import { formatCode } from "./code.js";
import type { Lang } from "./i18n.js";
import { shortNotes } from "./notes.js";
import type { InvitePreview } from "./preview.js";
import { formatSize, type LatestRelease } from "./release.js";
import { DOWNLOAD_PATH, JOIN_PATH, RELEASES_URL } from "./theme.js";

export const GUILD_ID = "1586032384699138244";
/** Dünya kartının paylaşılabildiği kanallar: #oyuncu-ara, #dünyanı-göster. */
export const WORLD_CHANNELS: readonly string[] = ["1586040357328527530", "1586040239426773052"];
/** #yardım forumu. */
export const HELP_CHANNEL = "1586041144603709592";

const GREEN = 0x6cc04a;
const GREY = 0x6b6b6b;
export const EPHEMERAL = 1 << 6;
export const COMPONENTS_V2 = 1 << 15;

type Component = Record<string, unknown>;

const text = (content: string): Component => ({ type: 10, content });
const link = (label: string, url: string): Component => ({ type: 2, style: 5, label, url });
const button = (label: string, customId: string, style: 1 | 2): Component => ({ type: 2, style, label, custom_id: customId });
const row = (...components: Component[]): Component => ({ type: 1, components });
const divider: Component = { type: 14, divider: true, spacing: 1 };
const small = (s: string) =>
  s
    .split("\n")
    .map((l) => `-# ${l}`)
    .join("\n");

export interface Message {
  flags: number;
  allowed_mentions: { parse: string[] };
  components: Component[];
}

const message = (components: Component[], accent: number, open: boolean): Message => ({
  flags: COMPONENTS_V2 | (open ? 0 : EPHEMERAL),
  // Bot kimseyi etiketlemez.
  allowed_mentions: { parse: [] },
  components: [{ type: 17, accent_color: accent, components }],
});

/** Oyuncunun yazdığı ad: biçim, etiket ve bağlantı olarak yorumlanmasın; tek satır. */
export const escapeMd = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .trim()
    .replace(/[\\*_~`|>#[\]()<@:/.-]/g, "\\$&");

const T = {
  tr: {
    download: "İndir",
    dlTitle: "Cubby'yi indir",
    dlBody: "Kur, dünyanı aç, 6 karakterlik kodu arkadaşına gönder.",
    dlMeta: (version: string, size: string) => ["Ücretsiz", "Windows 10 / 11", version && `Sürüm ${version}`, size].filter(Boolean).join(" · "),
    unknownPublisher: "Windows \"bilinmeyen yayımcı\" derse: Ek bilgi › Yine de çalıştır.",
    news: "Yenilikler",
    allNews: "Tüm yenilikler",
    updates: "Cubby kuruluysa güncelleme kendiliğinden gelir.",
    noRelease: "Son sürüm bilgisi şu an alınamadı. Sürümler sayfasından bakabilirsin.",
    askHelp: (channel: string) => `Olmadı mı? ${channel} kanalında sor, birlikte bakalım.`,
    open: "Açık",
    players: (n: number) => (n > 0 ? `${n} oyuncu oyunda` : "hemen girebilirsin"),
    closed: "Şu an kapalı",
    unknown: "Durumu bilinmiyor",
    mods: (n: number) => `${n} mod · Cubby gerekenleri kendisi kurar`,
    code: "Davet kodu",
    sharedBy: (id: string) => `<@${id}> paylaştı`,
    checked: "Son bakış",
    join: "Katıl",
    refresh: "Yenile",
    remove: "Kaldır",
    share: "Paylaş",
    warn: "Kartı şimdilik yalnız sen görüyorsun. Paylaşırsan **gören herkes davet bağlantını açabilir**. Vazgeçersen Cubby'de kodu yenile; eski davet geçersiz olur.",
    removed: "Dünya kartı kaldırıldı.",
    gone: "Bu davet artık geçerli değil: kodu yenilenmiş ya da uzun süredir kullanılmamış.",
    badCode: "Davet kodunu okuyamadım. Kod 6 karakterdir (örneğin K7M-2QX); bağlantının tamamını da yapıştırabilirsin.",
    notFound: "Bu kodla bir davet bulamadım. Yenilenmiş olabilir; Cubby'de dünyanın Davet bölümünden güncel kodu al.",
    wrongChannel: (channels: string) => `Dünya kartı şu kanallarda paylaşılıyor: ${channels}`,
    tooMany: "Çok hızlı gidiyorsun. Biraz bekleyip tekrar dene.",
    already: "Bu kartı zaten paylaştın.",
    notYours: "Kartı yalnız paylaşan kaldırabilir.",
    onlyHere: "Bu komutlar yalnız Cubby sunucusunda çalışır.",
    failed: "Bir şey ters gitti. Birazdan tekrar dene.",
  },
  en: {
    download: "Download",
    dlTitle: "Download Cubby",
    dlBody: "Install it, open your world, send your friend the 6-character code.",
    dlMeta: (version: string, size: string) => ["Free", "Windows 10 / 11", version && `Version ${version}`, size].filter(Boolean).join(" · "),
    unknownPublisher: "If Windows says \"unknown publisher\": More info › Run anyway.",
    news: "What's new (in Turkish)",
    allNews: "All release notes",
    updates: "If you already have Cubby, it updates itself.",
    noRelease: "Couldn't get the latest version right now. You can check the releases page.",
    askHelp: (channel: string) => `Still stuck? Ask in ${channel} and we'll take a look together.`,
    open: "Open",
    players: (n: number) => (n > 0 ? `${n} ${n === 1 ? "player" : "players"} online` : "you can join now"),
    closed: "Closed right now",
    unknown: "Status unknown",
    mods: (n: number) => `${n} ${n === 1 ? "mod" : "mods"} · Cubby installs what's needed`,
    code: "Invite code",
    sharedBy: (id: string) => `Shared by <@${id}>`,
    checked: "Last checked",
    join: "Join",
    refresh: "Refresh",
    remove: "Remove",
    share: "Share",
    warn: "Only you can see this card for now. If you share it, **anyone who sees it can open your invite link**. If you change your mind, renew the code in Cubby; the old invite stops working.",
    removed: "The world card was removed.",
    gone: "This invite no longer works: its code was renewed or it hasn't been used for a long time.",
    badCode: "I couldn't read that invite code. Codes have 6 characters (e.g. K7M-2QX); you can also paste the whole link.",
    notFound: "I couldn't find an invite with this code. It may have been renewed; get the current one from your world's Invite section in Cubby.",
    wrongChannel: (channels: string) => `World cards can be shared in: ${channels}`,
    tooMany: "You're going too fast. Wait a moment and try again.",
    already: "You've already shared this card.",
    notYours: "Only the person who shared the card can remove it.",
    onlyHere: "These commands only work in the Cubby server.",
    failed: "Something went wrong. Try again in a moment.",
  },
} satisfies Record<Lang, Record<string, unknown>>;

export type Notice = "removed" | "gone" | "badCode" | "notFound" | "tooMany" | "already" | "notYours" | "onlyHere" | "failed";

/** Yardım konuları; ekran adları uygulamadakiyle aynı (`src/i18n`). */
export const HELP = {
  create: {
    tr: ["Dünya kurma", "1. Cubby'de **Yeni dünya**'ya bas, türünü ve sürümünü seç.\n2. Gerekenleri Cubby kendisi indirir.\n3. **Başlat ve katıl**'a bas; dünya açılır, oyun da içinde başlar."],
    en: ["Create a world", "1. In Cubby, click **New world** and pick its type and version.\n2. Cubby downloads everything it needs.\n3. Click **Start & join**; the world opens and the game starts in it."],
  },
  invite: {
    tr: ["Arkadaşını çağırma", "1. Dünyanda **Davet et**'e bas.\n2. 6 karakterlik kodu ya da bağlantıyı arkadaşına gönder.\n3. Oynarken dünyan ve Cubby açık kalsın.\n\nModem ayarı gerekmez. Kodu yenilersen eski davet geçersiz olur."],
    en: ["Invite a friend", "1. Click **Invite** on your world.\n2. Send your friend the 6-character code or the link.\n3. Keep your world and Cubby open while you play.\n\nNo router setup needed. If you renew the code, the old invite stops working."],
  },
  join: {
    tr: ["Koda katılma", "1. Cubby'yi kur ve aç.\n2. **Katıl**'a bas, arkadaşının gönderdiği kodu yaz ya da bağlantıyı yapıştır.\n3. Gereken modları Cubby kurar, oyun doğru sürümle açılır.\n\nTLauncher ile de girebilirsin. Oynarken Cubby açık kalsın."],
    en: ["Join with a code", "1. Install and open Cubby.\n2. Click **Join**, then type the code your friend sent or paste the link.\n3. Cubby installs the mods you need and the game opens with the right version.\n\nTLauncher works too. Keep Cubby open while you play."],
  },
  connect: {
    tr: ["Bağlanamıyorum", "- Dünya sahibinin Cubby'si ve dünyası açık mı?\n- Kod yenilenmiş olabilir; güncel kodu iste.\n- Dünya sahibi **Oyuncular**'a baksın: girmeye çalıştıysan orada **İzin ver** çıkar.\n- İkiniz de Cubby'yi güncelleyin, sonra kapatıp açın.\n- **Ayarlar**'da **Sorunları gider** › **Şimdi denetle**'yi deneyin."],
    en: ["I can't connect", "- Are the host's Cubby and world both open?\n- The code may have been renewed; ask for the current one.\n- Ask the host to check **Players**: if you tried to join, **Allow** shows up there.\n- Update Cubby on both computers, then restart it.\n- In **Settings**, try **Fix problems** › **Check now**."],
  },
  mods: {
    tr: ["Mod ekleme", "1. Dünyanda **Modlar**'ı aç, **Keşfet**'e geç.\n2. Beğendiğini kur; sürüme uyanı ve gerektirdiklerini Cubby seçer.\n3. Dünya açıksa yeniden başlat.\n\nArkadaşların bir şey indirmez, gereken modlar katılırken kurulur. Modlar için dünyanın modlu türde olması gerekir."],
    en: ["Add mods", "1. Open **Mods** on your world and go to **Browse**.\n2. Install what you like; Cubby picks the matching version and anything it depends on.\n3. If the world is open, restart it.\n\nYour friends don't download anything; the mods they need install when they join. The world has to be a modded one."],
  },
} satisfies Record<string, Record<Lang, [string, string]>>;

export type Topic = keyof typeof HELP;
export const isTopic = (v: unknown): v is Topic => typeof v === "string" && Object.hasOwn(HELP, v);

/** Kısa bildirim; hep yalnız yazana. */
export const notice = (lang: Lang, key: Notice): Message => message([text(T[lang][key])], GREY, false);
export const wrongChannel = (lang: Lang): Message =>
  message([text(T[lang].wrongChannel(WORLD_CHANNELS.map((c) => `<#${c}>`).join(", ")))], GREY, false);

/** Herkese açık cevap Türkçe, altında küçük İngilizce; yalnız yazana olan kendi dilinde. */
const both = (lang: Lang, open: boolean, make: (l: Lang) => string): Component[] =>
  open ? [text(make("tr")), text(small(make("en")))] : [text(make(lang))];

export function downloadMessage(lang: Lang, open: boolean, r: LatestRelease | null, origin: string): Message {
  const l = open ? "tr" : lang;
  const meta = (x: Lang) => T[x].dlMeta(r?.version ?? "", r ? formatSize(r.size) : "");
  return message(
    [
      text(`## ${T[l].dlTitle}`),
      ...both(lang, open, (x) => `${T[x].dlBody}\n${meta(x)}`),
      divider,
      ...both(lang, open, (x) => T[x].unknownPublisher),
      row(link(T[l].download, `${origin}${DOWNLOAD_PATH}`)),
    ],
    GREEN,
    open,
  );
}

export function versionMessage(lang: Lang, open: boolean, r: LatestRelease | null, origin: string): Message {
  const l = open ? "tr" : lang;
  if (!r) return message([...both(lang, open, (x) => T[x].noRelease), row(link(T[l].allNews, RELEASES_URL))], GREY, open);
  return message(
    [
      text(`## Cubby ${r.version}`),
      ...(r.notes ? [text(`### ${T[l].news}\n${shortNotes(r.notes)}`)] : []),
      divider,
      ...both(lang, open, (x) => T[x].updates),
      row(link(T[l].download, `${origin}${DOWNLOAD_PATH}`), link(T[l].allNews, `${RELEASES_URL}/tag/v${r.version}`)),
    ],
    GREEN,
    open,
  );
}

export function helpMessage(lang: Lang, open: boolean, topic: Topic): Message {
  const ask = (x: Lang) => T[x].askHelp(`<#${HELP_CHANNEL}>`);
  const l = open ? "tr" : lang;
  return message(
    [
      text(`## ${HELP[topic][l][0]}`),
      text(HELP[topic][l][1]),
      // Küçük yazıda numaralı liste ve boş satır bozuluyor; İngilizcesi komutu yazana kendi dilinde zaten çıkar.
      divider,
      text(ask(l)),
      ...(open ? [text(small("In English: type /help"))] : []),
    ],
    GREEN,
    open,
  );
}

export interface CardOpts {
  code: string;
  origin: string;
  /** Unix saniye: duruma bakılan an. */
  now: number;
}

function worldBody(l: Lang, p: InvitePreview, o: CardOpts): Component[] {
  const t = T[l];
  const s = p.status;
  const status = !s ? t.unknown : s.state === "open" ? `**${t.open}** · ${t.players(s.players)}` : t.closed;
  const lines = [status, p.tech, p.mods > 0 ? t.mods(p.mods) : ""].filter(Boolean);
  return [
    ...(p.cover ? [{ type: 12, items: [{ media: { url: `${o.origin}${p.cover}` } }] }] : []),
    text(`## ${escapeMd(p.world) || "Minecraft"}`),
    // Ortak dünyada açabilenlerin adları davet sayfasında var; herkese açık karta konmaz.
    text(lines.join("\n")),
    text(`${t.code}: \`${formatCode(o.code)}\``),
  ];
}

const accentOf = (p: InvitePreview) => (p.status?.state === "open" ? GREEN : GREY);
const joinUrl = (o: CardOpts) => `${o.origin}${JOIN_PATH}/${o.code}`;

/** Paylaşmadan önce yalnız yazana. */
export function worldPreview(lang: Lang, p: InvitePreview, o: CardOpts): Message {
  const t = T[lang];
  return message([...worldBody(lang, p, o), divider, text(t.warn), row(button(t.share, `share:${o.code}`, 1))], accentOf(p), false);
}

/** Kanala düşen kart; düğmeler paylaşanın kimliğini taşır (Discord imzaladığı için güvenilir). */
export function worldCard(lang: Lang, p: InvitePreview, o: CardOpts, sharer: string): Message {
  const t = T[lang];
  return message(
    [
      ...worldBody(lang, p, o),
      row(
        link(t.join, joinUrl(o)),
        button(t.refresh, `refresh:${o.code}:${sharer}:${lang}`, 2),
        button(t.remove, `remove:${o.code}:${sharer}:${lang}`, 2),
      ),
      text(small(`${t.sharedBy(sharer)} · ${t.checked} <t:${o.now}:R>`)),
    ],
    accentOf(p),
    true,
  );
}

/** Kartın yerine geçen kısa yazı (kaldırıldı, davet geçersiz). */
export const cardEnd = (lang: Lang, key: "removed" | "gone"): Message => message([text(small(T[lang][key]))], GREY, true);

const tr = (s: string) => ({ tr: s });
const showAll = {
  type: 5,
  name: "public",
  name_localizations: tr("herkese-göster"),
  description: "Show the answer to everyone in the channel",
  description_localizations: tr("Cevabı kanaldaki herkes görsün"),
};

/** Kayıt edilecek komutlar: temel ad İngilizce, Discord'u Türkçe olana Türkçe görünür. */
export const COMMANDS = [
  {
    type: 1,
    name: "download",
    name_localizations: tr("indir"),
    description: "Get the latest version of Cubby",
    description_localizations: tr("Cubby'nin son sürümünü indir"),
    options: [showAll],
  },
  {
    type: 1,
    name: "version",
    name_localizations: tr("sürüm"),
    description: "See the latest version and what's new",
    description_localizations: tr("Son sürümü ve yenilikleri gör"),
    options: [showAll],
  },
  {
    type: 1,
    name: "help",
    name_localizations: tr("yardım"),
    description: "Short answers to common questions",
    description_localizations: tr("Sık sorulanlara kısa cevaplar"),
    options: [
      {
        type: 3,
        name: "topic",
        name_localizations: tr("konu"),
        description: "What do you need help with?",
        description_localizations: tr("Hangi konuda yardım lazım?"),
        required: true,
        choices: Object.entries(HELP).map(([value, h]) => ({ name: h.en[0], name_localizations: tr(h.tr[0]), value })),
      },
      showAll,
    ],
  },
  {
    type: 1,
    name: "world",
    name_localizations: tr("dünya"),
    description: "Share your world as a card",
    description_localizations: tr("Dünyanı kart olarak paylaş"),
    options: [
      {
        type: 3,
        name: "code",
        name_localizations: tr("kod"),
        description: "Invite code or link from Cubby",
        description_localizations: tr("Cubby'deki davet kodu ya da bağlantısı"),
        required: true,
        max_length: 200,
      },
    ],
  },
];
