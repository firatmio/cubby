/**
 * Kullanım Koşulları (`/terms` → `/api/page?terms=1`). Gizlilik sayfasıyla aynı düzen. Bir koşul
 * değişirse tarih de güncellenir.
 */

import { escapeHtml as e, layout } from "./html.js";
import type { Lang } from "./i18n.js";
import { PROSE_STYLE } from "./privacy.js";
import { CONTACT, DISCORD_URL, LICENSE_URL, type HeaderUser } from "./theme.js";

interface Section {
  title: string;
  text?: string;
  items?: string[];
}

const TEXT: Record<Lang, { title: string; lede: string; updated: string; sections: Section[]; contact: string }> = {
  tr: {
    title: "Kullanım Koşulları",
    lede: "Cubby'yi ve bu siteyi kullanırken geçerli olan kurallar. Kısa tuttuk; sorun olursa yaz.",
    updated: "Son güncelleme: Aralık 2026",
    sections: [
      {
        title: "Cubby nedir",
        text: "Cubby, Minecraft sunucusunu senin bilgisayarında kurup çalıştıran ve arkadaşlarını davet etmeni sağlayan ücretsiz bir uygulamadır. Cubby hesabı isteğe bağlıdır; profil, arkadaşlar ve web girişi için kullanılır.",
      },
      {
        title: "Olduğu gibi sunulur",
        text: "Cubby ücretsizdir ve \"olduğu gibi\" sunulur. Çalışması için elimizden geleni yaparız ama kesintisiz ya da hatasız çalışacağını garanti etmeyiz. Dünyalarının yedeğini almak senin elindedir; veri kaybından, kesintiden ya da bunların sonuçlarından sorumlu tutulamayız.",
      },
      {
        title: "Dünyan senin sorumluluğunda",
        text: "Sunucu senin bilgisayarında çalışır. Dünyanda olanlardan, kimi davet ettiğinden ve dünyaya eklenen içerikten sen sorumlusun.",
      },
      {
        title: "Minecraft kuralları",
        text: "Minecraft'ı ve sunucunu kullanırken Mojang'ın Minecraft Son Kullanıcı Lisans Sözleşmesi'ne (EULA) ve topluluk kurallarına uyman gerekir. Cubby, Mojang ya da Microsoft ile bağlantılı değildir; onlar tarafından onaylanmamıştır.",
      },
      {
        title: "Hesap ve profil",
        text: "Hesabını ve profilini başkalarını rahatsız etmek için kullanamazsın. Şunlar yasaktır:",
        items: [
          "Başka birini taklit etmek ya da yanıltıcı ad kullanmak",
          "Hakaret, taciz, nefret söylemi içeren ad, avatar ya da dünya adları",
          "Spam, toplu arkadaşlık isteği ya da sistemi kötüye kullanmak",
          "Başkasının hesabına izinsiz girmeye çalışmak",
        ],
      },
      {
        text: "Bu kurallara uyulmazsa profili gizleyebilir, hesabı askıya alabilir ya da kapatabiliriz. Hesabını dilediğin an Hesabım sayfasından silebilirsin.",
        title: "Kurallara uyulmazsa",
      },
      {
        title: "Modlar ve içerik",
        text: "Keşfet'te gördüğün modlar, shader'lar ve paketler Modrinth'ten gelir ve yapımcılarına aittir; her birinin kendi lisansı vardır. Cubby bunları yalnızca indirip kurmana yardım eder.",
      },
      {
        title: "Açık kaynak",
        text: "Cubby'nin kaynak kodu GNU GPL-3.0 lisansıyla yayımlanır. Lisansın verdiği haklar bu koşullardan etkilenmez.",
      },
      {
        title: "Değişiklikler",
        text: "Bu koşulları zamanla güncelleyebiliriz. Önemli bir değişiklik olursa sayfanın üstündeki tarih değişir; Cubby'yi kullanmaya devam etmen yeni koşulları kabul ettiğin anlamına gelir.",
      },
    ],
    contact: "İletişim",
  },
  en: {
    title: "Terms of Service",
    lede: "The rules for using Cubby and this site. We kept them short; if something's wrong, write to us.",
    updated: "Last updated: December 2026",
    sections: [
      {
        title: "What Cubby is",
        text: "Cubby is a free app that sets up and runs a Minecraft server on your computer and lets you invite your friends. A Cubby account is optional; it's used for your profile, friends and signing in on the web.",
      },
      {
        title: "Provided as is",
        text: "Cubby is free and provided \"as is\". We do our best to keep it working, but we don't guarantee it will run without interruptions or errors. Backing up your worlds is up to you; we can't be held responsible for data loss, outages or their consequences.",
      },
      {
        title: "Your world, your responsibility",
        text: "The server runs on your computer. You're responsible for what happens in your world, who you invite and the content added to it.",
      },
      {
        title: "Minecraft's rules",
        text: "When using Minecraft and your server, you must follow Mojang's Minecraft End User License Agreement (EULA) and community standards. Cubby is not affiliated with or endorsed by Mojang or Microsoft.",
      },
      {
        title: "Account and profile",
        text: "You can't use your account or profile to harm others. The following are not allowed:",
        items: [
          "Impersonating someone or using a misleading name",
          "Names, avatars or world names that insult, harass or spread hate",
          "Spam, mass friend requests or abusing the system",
          "Trying to get into someone else's account without permission",
        ],
      },
      {
        title: "If the rules are broken",
        text: "If these rules are broken we may hide a profile, suspend or close an account. You can delete your account at any time from the My account page.",
      },
      {
        title: "Mods and content",
        text: "The mods, shaders and packs in Discover come from Modrinth and belong to their creators; each has its own license. Cubby only helps you download and install them.",
      },
      {
        title: "Open source",
        text: "Cubby's source code is released under the GNU GPL-3.0 license. The rights that license gives you are not affected by these terms.",
      },
      {
        title: "Changes",
        text: "We may update these terms over time. If something important changes, the date at the top of this page changes; continuing to use Cubby means you accept the new terms.",
      },
    ],
    contact: "Contact",
  },
};

export function termsPage(lang: Lang, origin: string, user: HeaderUser = null): string {
  const t = TEXT[lang];
  const sections = t.sections
    .map(
      (s) =>
        `<h2>${e(s.title)}</h2>${s.text ? `<p>${e(s.text)}</p>` : ""}${s.items ? `<ul>${s.items.map((i) => `<li>${e(i)}</li>`).join("")}</ul>` : ""}`,
    )
    .join("\n");
  const license = lang === "tr" ? "Lisansın tam metni" : "Full license text";
  return layout(
    lang,
    { title: `${t.title} • Cubby`, desc: t.lede, url: `${origin}/terms`, image: `${origin}/icon.png` },
    { style: PROSE_STYLE, path: "/terms", plain: true, user },
    `<main class="prose">
<h1>${e(t.title)}</h1>
<p>${e(t.lede)}</p>
<small>${e(t.updated)}</small>
${sections}
<p><a href="${LICENSE_URL}" rel="noopener">${e(license)}</a></p>
<h2>${e(t.contact)}</h2>
<p><a href="${DISCORD_URL}" rel="noopener">Discord</a> · <a href="mailto:${CONTACT}">${CONTACT}</a></p>
</main>`,
  );
}
