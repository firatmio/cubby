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
        text: "Cubby'yi hesapsız kullanabilirsin. Dünyaların ve ayarların yalnız senin bilgisayarında durur. Bir davet kodu oluşturduğunda davetin bilgileri (dünyanın adı, sürüm, oyundaki adın, varsa kapak ve açık/kapalı durumu) davet sayfası için sunucuda tutulur. Bunlar en çok 60 gün sonra kendiliğinden silinir; daveti kaldırınca hemen silinir.",
      },
      {
        title: "Cubby hesabında tuttuklarımız",
        items: [
          "Kullanıcı adın, görünen adın ve avatarın (hazır kafa ya da yüklediğin skin).",
          "Bağladığın bilgisayarların anahtarları, verdiğin adlar ve son görülme zamanları. Anahtar, bilgisayarının Cubby'ye özel kimliğidir; başka bir şey içermez.",
          "Webden girmek için eklediğin yöntemler: e-posta adresin, parolanın özeti (parolanın kendisi değil) ve Discord ya da Google hesabının kimliği ile adı. Discord'dan yalnız kullanıcı adını, Google'dan yalnız e-posta adresini alırız.",
          "Web oturumların: 30 gün geçerlidir; hangi tarayıcıdan girildiği oturumla birlikte tutulur.",
          "Profilinde göstermeyi seçtiğin dünyaların davet kodları.",
        ],
      },
      {
        title: "Kısa süreli tutulanlar",
        items: [
          "E-posta giriş kodları 10 dakika, eşleme ve bağlama kodları 10 dakika geçerlidir.",
          "Kötüye kullanımı önlemek için IP adresin ve giriş denediğin e-posta adresi istek sınırlarında en çok bir gün tutulur.",
        ],
      },
      {
        title: "Görünürlük",
        text: "Profilin varsayılan olarak gizlidir. \"Profilimi herkese göster\"i açarsan avatarın, görünen adın, kullanıcı adın, katılma tarihin ve profilde göstermeyi seçtiğin dünyalar herkese görünür. Davet sayfalarında da adının yanında profil bağlantın çıkar. E-posta adresin ve giriş yöntemlerin hiçbir zaman görünmez.",
      },
      {
        title: "Nerede tutuluyor",
        text: "Site ve hesap uçları Vercel'de (Frankfurt) çalışır. Hesaplar Neon (Postgres), kısa süreli veriler ve davetler Upstash (Redis) üzerindedir. E-postalar kendi posta sunucumuzdan (quacomes.com) gönderilir. Reklam, analiz ya da izleme aracı kullanmıyoruz; çerezler yalnız oturum ve dil seçimi içindir. Verilerini satmıyor, kimseyle paylaşmıyoruz.",
      },
      {
        title: "Silme ve hakların",
        text: "Hesabını istediğin an cubby.quacomes.com/account sayfasındaki \"Hesabı sil\" ile silebilirsin: hesabın, avatarın, cihaz bağlantıların, giriş yöntemlerin ve oturumların hemen silinir. Tek tek giriş yöntemlerini ve bilgisayarları da aynı sayfadan kaldırabilirsin. KVKK ve GDPR kapsamındaki bilgi alma, düzeltme ve silme isteklerin için bize yazabilirsin.",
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
        text: "You can use Cubby without an account. Your worlds and settings stay on your computer. When you create an invite code, the invite's details (world name, version, your in-game name, the cover and whether it's open) are kept on the server for the invite page. They are deleted automatically after at most 60 days, and right away when you remove the invite.",
      },
      {
        title: "What a Cubby account keeps",
        items: [
          "Your username, display name and avatar (a preset head or a skin you uploaded).",
          "The keys of the computers you linked, the names you gave them and when they were last seen. A key is your computer's Cubby-only identity and contains nothing else.",
          "The web sign-in methods you added: your email address, a hash of your password (never the password itself), and your Discord or Google account ID and name. From Discord we only get your username; from Google only your email address.",
          "Your web sessions: valid for 30 days; the browser you signed in from is kept with the session.",
          "The invite codes of worlds you chose to show on your profile.",
        ],
      },
      {
        title: "Kept briefly",
        items: [
          "Email sign-in codes last 10 minutes; pairing and linking codes last 10 minutes.",
          "To prevent abuse, your IP address and the email you tried to sign in with are kept in rate limits for at most a day.",
        ],
      },
      {
        title: "Visibility",
        text: "Your profile is private by default. If you turn on \"Show my profile to everyone\", your avatar, display name, username, join date and the worlds you chose to show become public, and invite pages link to your profile next to your name. Your email address and sign-in methods are never shown.",
      },
      {
        title: "Where it's stored",
        text: "The site and account endpoints run on Vercel (Frankfurt). Accounts live in Neon (Postgres); short-lived data and invites in Upstash (Redis). Emails are sent from our own mail server (quacomes.com). We use no ads, analytics or tracking; cookies are only for your session and language. We don't sell or share your data.",
      },
      {
        title: "Deletion and your rights",
        text: "You can delete your account at any time with \"Delete account\" on cubby.quacomes.com/account: your account, avatar, linked computers, sign-in methods and sessions are deleted right away. You can also remove single sign-in methods and computers there. For access, correction or deletion requests under GDPR or KVKK, write to us.",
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
    { title: `${t.title} — Cubby`, desc: t.lede, url: `${origin}/privacy`, image: `${origin}/icon.png` },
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
