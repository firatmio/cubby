/**
 * Gizlilik sayfası (`/privacy` → `/api/page?privacy=1`). Sitede ve hesapta toplanan veriler, ne
 * kadar tutuldukları ve nasıl silindikleri. Bir veri ya da süre değişirse burası da güncellenir.
 */

import { escapeHtml as e, layout } from "./html.js";
import type { Lang } from "./i18n.js";
import type { HeaderUser } from "./theme.js";

/** Gizlilik soruları ve KVKK/GDPR istekleri için tek iletişim adresi. */
export const PRIVACY_CONTACT = "firattunaarslan@gmail.com";

/** Gizlilik ve Kullanım Koşulları'nın ortak metin düzeni. */
export const PROSE_STYLE = `
.prose{display:grid;gap:14px;width:100%;max-width:calc(760px + 2 * var(--m));margin:0 auto;padding:8vh var(--m) 0}
.prose h1{margin-bottom:6px;font-size:clamp(40px,5vw,64px);line-height:1;letter-spacing:-.035em;font-weight:740}
.prose h2{margin-top:26px;font-size:22px;letter-spacing:-.01em}
.prose p,.prose li{color:var(--text-2);font-size:16.5px}
.prose>p:first-of-type{color:var(--text);font-size:19px}
.prose ul{display:grid;gap:8px;padding-left:20px}
.prose b{color:var(--text)}
.prose a{color:var(--accent)}
.prose small{color:var(--text-3);font-size:14px}
`;
const STYLE = PROSE_STYLE;

interface Section {
  title: string;
  text?: string;
  items?: string[];
}

const TEXT: Record<Lang, { title: string; lede: string; updated: string; sections: Section[]; contact: string }> = {
  tr: {
    title: "Gizlilik",
    lede: "Cubby'nin hangi bilgileri neden tuttuğu, nerede ve ne kadar süre tuttuğu, bunları nasıl sileceğin.",
    updated: "Son güncelleme: Aralık 2026",
    sections: [
      {
        title: "Hesap açmadan",
        text: "Cubby'yi hesapsız kullanabilirsin. Dünyaların ve ayarların yalnız senin bilgisayarında durur. Bir davet kodu oluşturduğunda davetin bilgileri (dünyanın adı, sürüm, oyundaki adın, varsa kapak ve açık/kapalı durumu) davet sayfası için sunucuda tutulur. Bunlar en çok 60 gün sonra kendiliğinden silinir; daveti kaldırınca hemen silinir. Davette bilgisayarının yerel ağ adresi (ör. 192.168.x.x) ve Cubby'nin bağlantı portu da bulunur; aynı ağdaki arkadaşın doğrudan bağlanabilsin diye. Davet koduna sahip olan bunları görebilir.",
      },
      {
        title: "Cubby hesabında tuttuklarımız",
        items: [
          "Kullanıcı adın, görünen adın ve avatarın (hazır kafa ya da yüklediğin skin).",
          "Bağladığın bilgisayarların anahtarları, verdiğin adlar ve son görülme zamanları. Anahtar, bilgisayarının Cubby'ye özel kimliğidir; başka bir şey içermez.",
          "Webden girmek için eklediğin yöntemler: e-posta adresin, parolanın özeti (parolanın kendisi değil) ve Discord ya da Google hesabının kimliği ile adı. Discord'dan yalnız kullanıcı adını, Google'dan yalnız e-posta adresini alırız.",
          "Web oturumların: 30 gün geçerlidir; hangi tarayıcıdan girildiği oturumla birlikte tutulur.",
          "Profilinde göstermeyi seçtiğin dünyaların davet kodları.",
          "Arkadaşların ve arkadaşlık isteklerin.",
          "Çevrimiçi durumun: hangi dünyada olduğun ve oyundaki Minecraft adın (kozmetiklerin oyunda doğru oyuncuda görünsün diye). Yalnız arkadaşların görür; birkaç dakika güncellenmezse kendiliğinden silinir.",
          "Kupaların ve rozetlerin: oynadığın dünyalardaki oyun istatistiklerinden (kazılan elmas, yürünen yol gibi) hesaplanan değerler.",
          "Cubby Kredisi (CC) defterin, aldığın ve giydiğin kozmetikler, arkadaşlarınla oynadığın gün başına dakika ve o gün kiminle oynadığın. Oyunda ne yazdığın ya da ne yaptığın tutulmaz.",
        ],
      },
      {
        title: "Google ile giriş",
        items: [
          "Google ile girdiğinde Google'dan yalnız iki şey alırız: Google hesabının kimliği ve e-posta adresin (openid ve email izinleri). Kişilerine, Drive'ına, takvimine ya da başka bir Google verisine erişmeyiz.",
          "Bunları yalnız seni Cubby hesabına tanıyıp giriş yaptırmak için kullanırız. Reklam, profil çıkarma ya da yapay zekâ eğitimi için kullanmayız, kimseye satmaz ya da vermeyiz.",
          "Hesabınla birlikte Neon (Postgres) üzerinde, şifreli bağlantıyla tutulur. Google girişini hesabından kaldırdığında hemen silinir; hesabını sildiğinde hesabınla birlikte 30 gün sonra kalıcı olarak silinir. Google hesabından Cubby'nin erişimini myaccount.google.com/permissions adresinden de kaldırabilirsin.",
          "Google API'lerinden gelen verilerin kullanımı, Sınırlı Kullanım koşulları dahil Google API Hizmetleri Kullanıcı Verileri Politikası'na uyar.",
        ],
      },
      {
        title: "Kısa süreli tutulanlar",
        items: [
          "E-posta giriş kodları 10 dakika, eşleme ve bağlama kodları 10 dakika geçerlidir.",
          "Kötüye kullanımı önlemek için IP adresin ve giriş denediğin e-posta adresi istek sınırlarında en çok bir gün tutulur.",
          "Webde \"Cubby uygulamasıyla gir\" kodu istediğinde tarayıcının adı (ör. Chrome · Windows) ve IP adresinden tahmin edilen yaklaşık konum (şehir, bölge, ülke) kodla birlikte en çok 10 dakika tutulur. Bunlar yalnız kodu uygulamada onaylarken sana gösterilir; tanımadığın bir yer görürsen onaylamazsın. IP adresinin kendisi saklanmaz.",
        ],
      },
      {
        title: "Discord botu",
        text: "Cubby'nin Discord sunucusundaki bot mesajlarını okuyamaz; yalnız komut yazdığında ya da düğmesine bastığında çalışır.",
        items: [
          "Kötüye kullanımı önlemek için Discord kullanıcı kimliğin istek sınırlarında en çok bir gün tutulur.",
          "Discord hesabını Cubby hesabınla yalnız sen Discord'a bağla sayfasında onaylarsan eşleştiririz. Bağlıyken sunucudakiler Cubby profilini /profil ile açabilir (profilin gizliyse içeriği görünmez) ve Discord'a Cubby kullanıcı adın gönderilir. Aynı sayfadan istediğinde kapatırsın; Discord'a gönderilmiş kullanıcı adını Discord'daki bağlantılarından kaldırabilirsin.",
          "/dünya ile paylaştığın kartta dünyanın adı, kapağı, sürümü, davet kodu ve o an kaç kişinin oynadığı görünür. Kartı istediğinde kaldırabilirsin; Discord kapağın bir kopyasını bir süre daha tutabilir.",
        ],
      },
      {
        title: "Hata raporları",
        text: "Cubby bir kez sorar; izin vermezsen hiçbir rapor gönderilmez. İzin verirsen Cubby, oyun ya da sunucu çöktüğünde ve uygulamada bir hata olduğunda şunlar gönderilir:",
        items: [
          "Hatanın metni ve programın neresinde olduğu, Cubby ve Windows sürümü, dil ve zaman.",
          "Oyun ya da sunucu çöktüyse Minecraft sürümü, kullandığın launcher ve modların adları ile sürümleri.",
          "Rastgele bir kurulum numarası: aynı bilgisayardan gelen raporlar birlikte görünsün diye. Hesabına ya da cihaz anahtarına bağlı değildir.",
          "Sohbet, tam günlük, dünya dosyaları ve hesabın gönderilmez. Kullanıcı adı, oyuncu ve dünya adı, davet kodu ve IP adresi gibi bilgiler rapordan gönderilmeden önce çıkarılır.",
          "Raporlar yalnız hataları düzeltmek için kullanılır ve 90 gün sonra silinir. İzni Ayarlar › Hakkında'dan istediğin an geri alabilirsin; o zaman gönderdiğin raporlar da silinir. Şifreli gece yedeklerinde en çok 30 gün daha kalabilirler.",
        ],
      },
      {
        title: "Görünürlük",
        text: "Profilin varsayılan olarak gizlidir. \"Profilimi herkese göster\"i açarsan avatarın, görünen adın, kullanıcı adın, katılma tarihin ve profilde göstermeyi seçtiğin dünyalar herkese görünür. Davet sayfalarında da adının yanında profil bağlantın çıkar. E-posta adresin ve giriş yöntemlerin hiçbir zaman görünmez.",
      },
      {
        title: "Nerede tutuluyor",
        text: "Site ve hesap uçları Vercel'de (Frankfurt) çalışır. Hesaplar Neon (Postgres), kısa süreli veriler ve davetler Upstash (Redis) üzerindedir. E-postalar kendi posta sunucumuzdan (quacomes.com) gönderilir. Reklam ya da izleme aracı kullanmıyor, uygulamayı nasıl kullandığını ölçmüyoruz (hata raporları yalnız izninle gönderilir); çerezler yalnız oturum ve dil seçimi içindir. Verilerini satmıyor, kimseyle paylaşmıyoruz.",
      },
      {
        title: "Silme ve hakların",
        text: "Hesabını istediğin an cubby.quacomes.com/account sayfasındaki \"Hesabı sil\" ile silebilirsin: oturumların hemen kapanır; hesabın, avatarın, cihaz bağlantıların, giriş yöntemlerin, kupaların, CC defterin ve kozmetiklerin hemen görünmez olur ve yanlışlıkla silmeye karşı 30 gün saklanır. Bu sürede aynı girişle ya da aynı bilgisayardan geri getirebilirsin; sonra kalıcı olarak silinir. Silmenin ne zaman ve nereden (uygulama ya da site) yapıldığı kaydı kalır; 30 gün sonra adın ve hesabının içeriği bu kayıttan da silinir. Uygulamada da Ayarlar › Hesap'tan silebilirsin. Tek tek giriş yöntemlerini ve bilgisayarları da aynı sayfadan kaldırabilirsin. KVKK ve GDPR kapsamındaki bilgi alma, düzeltme ve silme isteklerin için bize yazabilirsin.",
      },
    ],
    contact: "Sorular ve istekler için:",
  },
  en: {
    title: "Privacy",
    lede: "What Cubby keeps and why, where and for how long, and how to delete it.",
    updated: "Last updated: December 2026",
    sections: [
      {
        title: "Without an account",
        text: "You can use Cubby without an account. Your worlds and settings stay on your computer. When you create an invite code, the invite's details (world name, version, your in-game name, the cover and whether it's open) are kept on the server for the invite page. They are deleted automatically after at most 60 days, and right away when you remove the invite. The invite also carries your computer's local network address (e.g. 192.168.x.x) and Cubby's connection port, so a friend on the same network can connect directly. Anyone with the invite code can see them.",
      },
      {
        title: "What a Cubby account keeps",
        items: [
          "Your username, display name and avatar (a preset head or a skin you uploaded).",
          "The keys of the computers you linked, the names you gave them and when they were last seen. A key is your computer's Cubby-only identity and contains nothing else.",
          "The web sign-in methods you added: your email address, a hash of your password (never the password itself), and your Discord or Google account ID and name. From Discord we only get your username; from Google only your email address.",
          "Your web sessions: valid for 30 days; the browser you signed in from is kept with the session.",
          "The invite codes of worlds you chose to show on your profile.",
          "Your friends and friend requests.",
          "Your online status: which world you're in and your in-game Minecraft name (so your cosmetics show on the right player in game). Only your friends see it; it is deleted on its own if it isn't refreshed for a few minutes.",
          "Your trophies and badges: values worked out from your in-game statistics in the worlds you play (diamonds mined, distance walked and so on).",
          "Your Cubby Credits (CC) ledger, the cosmetics you got and wear, the minutes per day you played with friends and who you played with that day. Nothing you type or do in the game is kept.",
        ],
      },
      {
        title: "Signing in with Google",
        items: [
          "When you sign in with Google we get only two things from Google: your Google account ID and your email address (the openid and email scopes). We don't access your contacts, Drive, calendar or any other Google data.",
          "We use them only to recognise you and sign you in to your Cubby account. We don't use them for ads, profiling or training AI, and we never sell or hand them to anyone.",
          "They're stored with your account in Neon (Postgres) over an encrypted connection. They're deleted right away when you remove Google sign-in from your account; when you delete your account they're deleted for good with it after 30 days. You can also revoke Cubby's access from your Google account at myaccount.google.com/permissions.",
          "Cubby's use of information received from Google APIs adheres to the Google API Services User Data Policy, including the Limited Use requirements.",
        ],
      },
      {
        title: "Kept briefly",
        items: [
          "Email sign-in codes last 10 minutes; pairing and linking codes last 10 minutes.",
          "To prevent abuse, your IP address and the email you tried to sign in with are kept in rate limits for at most a day.",
          "When you ask for a \"Sign in with the Cubby app\" code on the web, your browser's name (e.g. Chrome · Windows) and an approximate location guessed from your IP address (city, region, country) are kept with the code for at most 10 minutes. They're only shown to you when you approve the code in the app, so you can refuse if the place doesn't look like yours. Your IP address itself isn't stored.",
        ],
      },
      {
        title: "Discord bot",
        text: "The bot in Cubby's Discord server can't read your messages; it only runs when you use a command or press one of its buttons.",
        items: [
          "To prevent abuse, your Discord user ID is kept in rate limits for at most a day.",
          "We link your Discord account to your Cubby account only if you approve it on the Connect to Discord page. While connected, people in the server can open your Cubby profile with /profile (if it's private, its contents stay hidden) and your Cubby username is sent to Discord. You can turn it off on the same page whenever you like; the username already sent to Discord can be removed from your connections there.",
          "The card you share with /world shows your world's name, cover, version, invite code and how many people are playing at that moment. You can remove the card whenever you like; Discord may keep a copy of the cover for a while.",
        ],
      },
      {
        title: "Error reports",
        text: "Cubby asks once; if you say no, no reports are sent. If you agree, this is sent when Cubby, the game or a server crashes, or something in the app fails:",
        items: [
          "The error's text and where in the program it happened, the Cubby and Windows versions, the language and the time.",
          "If the game or a server crashed: the Minecraft version, the launcher you use, and the names and versions of the mods.",
          "A random install number, so reports from the same computer show up together. It isn't linked to your account or your computer's key.",
          "Chat, full logs, world files and your account are never sent. Details such as user names, player and world names, invite codes and IP addresses are removed before a report is sent.",
          "Reports are only used to fix errors and are deleted after 90 days. You can withdraw your permission at any time under Settings › About; the reports you sent are then deleted too. They can stay in encrypted nightly backups for up to 30 more days.",
        ],
      },
      {
        title: "Visibility",
        text: "Your profile is private by default. If you turn on \"Show my profile to everyone\", your avatar, display name, username, join date and the worlds you chose to show become public, and invite pages link to your profile next to your name. Your email address and sign-in methods are never shown.",
      },
      {
        title: "Where it's stored",
        text: "The site and account endpoints run on Vercel (Frankfurt). Accounts live in Neon (Postgres); short-lived data and invites in Upstash (Redis). Emails are sent from our own mail server (quacomes.com). We use no ads or tracking and don't measure how you use the app (error reports are sent only with your permission); cookies are only for your session and language. We don't sell or share your data.",
      },
      {
        title: "Deletion and your rights",
        text: "You can delete your account at any time with \"Delete account\" on cubby.quacomes.com/account: your sessions end right away; your account, avatar, linked computers, sign-in methods, trophies, CC ledger and cosmetics disappear right away and are kept for 30 days in case you deleted by mistake. During that time you can bring them back with the same sign-in or from the same computer; after that they're deleted for good. A record of when and where (app or site) the deletion happened stays; after 30 days your name and your account's contents are removed from that record too. You can also delete it in the app under Settings › Account. You can also remove single sign-in methods and computers there. For access, correction or deletion requests under GDPR or KVKK, write to us.",
      },
    ],
    contact: "Questions and requests:",
  },
};

export function privacyPage(lang: Lang, origin: string, user: HeaderUser = null): string {
  const t = TEXT[lang];
  const sections = t.sections
    .map(
      (s) =>
        `<h2>${e(s.title)}</h2>${s.text ? `<p>${e(s.text)}</p>` : ""}${
          s.items ? `<ul>${s.items.map((i) => `<li>${e(i)}</li>`).join("")}</ul>` : ""
        }`,
    )
    .join("\n");
  return layout(
    lang,
    { title: `${t.title} • Cubby`, desc: t.lede, url: `${origin}/privacy`, image: `${origin}/icon.png` },
    { style: STYLE, path: "/privacy", plain: true, user },
    `<main class="prose">
<h1>${e(t.title)}</h1>
<p>${e(t.lede)}</p>
<small>${e(t.updated)}</small>
${sections}
<h2>${e(t.contact)}</h2>
<p><a href="mailto:${PRIVACY_CONTACT}">${PRIVACY_CONTACT}</a></p>
</main>`,
  );
}
