/**
 * Rehberler: `/rehber/<ad>` (Türkçe) ve `/guide/<ad>` (İngilizce), listeleri `/rehber` ve `/guide`,
 * bir de `/sitemap.xml`. Her rehber oyuncunun Google'a yazdığı bir soruya cevap verir ve Cubby dışındaki
 * yolları da dürüstçe anlatır. Yeni rehber: `GUIDES`'a iki diliyle eklenir; liste ve site haritası kendiliğinden.
 */

import type { Lang } from "./i18n.js";
import { PROSE_STYLE } from "./privacy.js";
import { altPaths, DOWNLOAD_PATH, documentHtml, esc as e, GUIDES_PATH, LOCALIZED_PATHS, type AltPaths, type HeaderUser } from "./theme.js";

interface Section {
  title: string;
  text?: string[];
  steps?: string[];
  items?: string[];
  table?: { head: string[]; rows: string[][] };
}

interface GuideText {
  slug: string;
  /** Arama sonucundaki başlık. */
  title: string;
  h1: string;
  desc: string;
  lede: string;
  sections: Section[];
  faq: [string, string][];
}

interface Guide {
  /** İçeriğin son denetlendiği gün. */
  updated: string;
  tr: GuideText;
  en: GuideText;
}

export const GUIDES: Guide[] = [
  {
    updated: "2026-12-26",
    tr: {
      slug: "port-acmadan-minecraft-sunucusu",
      title: "Port açmadan Minecraft sunucusu kurma",
      h1: "Port açmadan Minecraft sunucusu kurma",
      desc: "Modem ayarına girmeden kendi bilgisayarında Minecraft sunucusu açmanın yolları: Cubby, e4mc, Hamachi ve tünel programları. Adım adım kurulum ve karşılaştırma.",
      lede: "Kendi bilgisayarında Minecraft sunucusu açmak için modeme girip port açman şart değil. Arkadaşlarının sana ulaşmasını sağlayan bir program yeter. Burada en kolay yolu adım adım, ötekileri de artısı ve eksisiyle bulacaksın.",
      sections: [
        {
          title: "Port açmak neden gerekiyordu?",
          text: [
            "Modemin, dışarıdan gelen bağlantıları varsayılan olarak kapatır. Arkadaşın senin sunucuna bağlanmak istediğinde modem isteği kime ileteceğini bilmez. Port açmak, modeme \"25565 numaralı porta gelen, bu bilgisayara gitsin\" demektir.",
            "Bazen bu da yetmez. İnternet sağlayıcın aynı dış IP'yi birçok eve birden veriyorsa (CGNAT), modemde port açsan bile kimse giremez. Port açmadan çalışan yollar bu durumda da işe yarar.",
          ],
        },
        {
          title: "En kolay yol: Cubby ile, adım adım",
          text: ["Cubby, Minecraft Java sunucusunu senin bilgisayarında kuran ücretsiz bir Windows uygulaması. Java'yı ve sunucu dosyalarını kendisi indirir."],
          steps: [
            "Cubby'yi indirip kur.",
            "\"Yeni dünya\"ya bas, sürümü ve istersen modları seç.",
            "\"Başlat ve katıl\"a bas. Sunucu açılır, oyun da seni dünyaya sokar.",
            "\"Davet et\"ten çıkan 6 karakterlik kodu arkadaşına gönder.",
            "Arkadaşın kendi Cubby'sinde \"Katıl\"a kodu yazar. Dünyada mod varsa ona da kendiliğinden iner.",
          ],
        },
        {
          title: "Cubby bunu nasıl yapıyor?",
          text: [
            "İki bilgisayar da dışarıya doğru bağlantı kurar ve ortada buluşur; bu yüzden modemde bir şey açmak gerekmez. Bağlantı şifrelidir ve mümkünse doğrudan iki bilgisayar arasındadır. Doğrudan kurulamazsa bir aktarma sunucusundan geçer, o zaman gecikme biraz artabilir.",
          ],
        },
        {
          title: "Port açmadan çalışan yolların karşılaştırması",
          table: {
            head: ["Yol", "Arkadaşın ne kurar?", "Kime uygun?"],
            rows: [
              ["Cubby", "Cubby", "Kalıcı ya da modlu bir dünyası olsun isteyen arkadaş grubuna"],
              ["e4mc modu", "Hiçbir şey", "Tek kişilik dünyasını o anlığına açmak isteyene; yalnız sen mod kurarsın"],
              ["Hamachi", "Hamachi", "Sunucusunu kendi kuran, küçük gruba"],
              ["Tünel programı (playit.gg gibi)", "Hiçbir şey", "Sunucuyu zaten kurmuş, yalnız adrese ihtiyacı olana"],
              ["Kiralık sunucu", "Hiçbir şey", "Dünya bilgisayarı kapalıyken de açık kalsın isteyene; çoğu aylık ücretli"],
            ],
          },
        },
        {
          title: "Bilmen gerekenler",
          items: [
            "Sunucu senin bilgisayarında çalıştığı için dünya, bilgisayarın açıkken açıktır.",
            "Hız senin internetinin yükleme hızına ve bilgisayarına bağlıdır.",
            "Cubby yalnız Windows 10 ve 11'de, Minecraft Java Edition ile çalışır.",
            "Kodunu yalnız tanıdıklarına ver. İstersen beyaz listeyle yalnız seçtiğin isimleri içeri alırsın.",
          ],
        },
      ],
      faq: [
        ["Port açmadan sunucu kurmak ücretsiz mi?", "Evet. Cubby ücretsiz ve açık kaynaklı. e4mc de ücretsiz; Hamachi ve tünel programlarının ücretsiz planlarında sınırlar olabilir."],
        ["CGNAT varsa çalışır mı?", "Evet. Port açmak CGNAT arkasında işe yaramaz, ama bu yollar dışarıdan gelen bağlantıya ihtiyaç duymaz."],
        ["Arkadaşımın oyunu satın almış olması gerekir mi?", "Cubby'de dünyanın ayarına bağlı. Premium olmayan arkadaşların da girebilir; her ad, o adla ilk giren bilgisayara bağlanır ve başkası o adla giremez."],
      ],
    },
    en: {
      slug: "minecraft-server-without-port-forwarding",
      title: "How to host a Minecraft server without port forwarding",
      h1: "How to host a Minecraft server without port forwarding",
      desc: "Ways to run a Minecraft server on your own PC without touching your router: Cubby, e4mc, Hamachi and tunnels. Step-by-step setup and an honest comparison.",
      lede: "You don't have to open a port on your router to run a Minecraft server on your own PC. You only need something that lets your friends reach you. Here is the easiest way step by step, plus the others with their trade-offs.",
      sections: [
        {
          title: "Why was port forwarding needed?",
          text: [
            "Your router blocks incoming connections by default. When a friend tries to reach your server, the router doesn't know which computer should get the request. Port forwarding tells it: \"anything on port 25565 goes to this PC\".",
            "Sometimes even that isn't enough. If your internet provider shares one public IP between many homes (CGNAT), nobody can get in even with the port open. The methods below work in that case too.",
          ],
        },
        {
          title: "The easiest way: Cubby, step by step",
          text: ["Cubby is a free Windows app that sets up a Minecraft Java server on your own computer. It downloads Java and the server files for you."],
          steps: [
            "Download and install Cubby.",
            "Press \"New world\", then pick a version and, if you like, mods.",
            "Press \"Start and join\". The server starts and the game takes you into the world.",
            "Send your friend the 6-character code from \"Invite\".",
            "Your friend types the code into \"Join\" in their own Cubby. If the world has mods, they install themselves.",
          ],
        },
        {
          title: "How does Cubby do it?",
          text: [
            "Both computers connect outwards and meet in the middle, so nothing has to be opened on the router. The connection is encrypted and, whenever possible, goes directly between the two computers. If a direct one can't be made it passes through a relay, which can add some latency.",
          ],
        },
        {
          title: "Ways to host without port forwarding, compared",
          table: {
            head: ["Method", "What does your friend install?", "Best for"],
            rows: [
              ["Cubby", "Cubby", "A group of friends who want a lasting or modded world"],
              ["e4mc mod", "Nothing", "Opening your single-player world for a while; only you install the mod"],
              ["Hamachi", "Hamachi", "Small groups who set up the server themselves"],
              ["A tunnel (such as playit.gg)", "Nothing", "People who already have a server and only need an address"],
              ["Rented server", "Nothing", "Keeping the world open while your PC is off; most cost a monthly fee"],
            ],
          },
        },
        {
          title: "Good to know",
          items: [
            "The server runs on your computer, so the world is open while your computer is on.",
            "Speed depends on your upload speed and your PC.",
            "Cubby runs on Windows 10 and 11 only, with Minecraft Java Edition.",
            "Only give your code to people you know. With the whitelist you can let in just the names you choose.",
          ],
        },
      ],
      faq: [
        ["Is hosting without port forwarding free?", "Yes. Cubby is free and open source. e4mc is free too; the free plans of Hamachi and tunnel services can have limits."],
        ["Does it work behind CGNAT?", "Yes. Port forwarding doesn't help behind CGNAT, but these methods don't need incoming connections."],
        ["Does my friend need to own the game?", "In Cubby it depends on the world's settings. Non-premium friends can join too; each name is tied to the computer that first joined with it, so nobody else can use it."],
      ],
    },
  },
  {
    updated: "2026-12-26",
    tr: {
      slug: "hamachi-olmadan-minecraft",
      title: "Hamachi olmadan arkadaşlarla Minecraft oynama",
      h1: "Hamachi olmadan arkadaşlarla Minecraft oynama",
      desc: "Hamachi kurmadan arkadaşlarınla Minecraft oynamanın yolları. Cubby, e4mc ve kiralık sunucu ne zaman daha iyi, Hamachi ne zaman yeterli?",
      lede: "Hamachi yıllardır çözüm oldu, ama tek yol değil. Herkesin aynı sanal ağa girmesi, IP kopyalaması ve \"bağlanamıyorum\" ile uğraşması gerekmiyor. İşte Hamachi'siz yollar ve hangisinin sana uyduğu.",
      sections: [
        {
          title: "Hamachi ne yapıyor, nerede zorluyor?",
          text: ["Hamachi, uzaktaki bilgisayarları aynı evdeymiş gibi gösteren sanal bir ağ kurar. Minecraft sunucusunu kurmaz; onu yine sen hazırlarsın."],
          items: [
            "Oynayacak herkesin Hamachi kurup ağa girmesi gerekir.",
            "Ücretsiz planda bir ağda en çok 5 bilgisayar olur.",
            "Sunucuyu, Java'yı ve modları herkes elle ayarlar.",
            "Güvenlik duvarı ya da sürücü sorunu çıkarsa çözmek sana kalır.",
          ],
        },
        {
          title: "1. Cubby: kod gönder, girsinler",
          text: ["Cubby sunucuyu senin bilgisayarında kurar ve açar. IP yok, sanal ağ yok; arkadaşın 6 karakterlik bir kod yazar."],
          steps: [
            "Cubby'yi kur, \"Yeni dünya\" ile dünyanı oluştur.",
            "\"Başlat ve katıl\"a bas.",
            "\"Davet et\"teki kodu arkadaşlarına gönder.",
            "Onlar da Cubby'de \"Katıl\"a kodu yazar. Oyun, kullandıkları launcher'la açılır.",
          ],
        },
        {
          title: "2. e4mc: tek kişilik dünyanı o an aç",
          text: ["e4mc bir Minecraft modu. Tek kişilik dünyanda \"LAN'a aç\" dediğinde sana bir adres verir, arkadaşların bu adresle girer. Yalnız sen kurarsın. Dünya, sen oyundan çıkınca kapanır."],
        },
        {
          title: "3. Kiralık sunucu ya da Realms: hep açık kalsın",
          text: ["Dünya sen yokken de açık kalsın istiyorsan kiralık sunucu ya da Minecraft Realms daha uygun. Realms ve çoğu kiralık sunucu aylık ücretlidir; ücretsiz olanlarda sıra beklemek gibi sınırlar olabilir."],
        },
        {
          title: "Hamachi ile Cubby arasındaki fark",
          table: {
            head: ["", "Hamachi", "Cubby"],
            rows: [
              ["Sunucuyu kim kurar?", "Sen", "Cubby"],
              ["Arkadaşın ne yapar?", "Hamachi kurar, ağa girer, IP yazar", "Cubby kurar, kod yazar"],
              ["Modlar", "Herkes elle kurar", "Katılırken kendiliğinden iner"],
              ["Kişi sınırı", "Ücretsiz planda ağ başına 5", "Dünyanın oyuncu sınırı kadar"],
              ["Başka oyunlar", "Çoğuyla çalışır", "Yalnız Minecraft Java"],
              ["Sistem", "Windows, Mac, Linux", "Windows 10 ve 11"],
            ],
          },
        },
        {
          title: "Hamachi ne zaman yeterli?",
          text: ["Zaten kurulu ve sorunsuz çalışıyorsa, en çok 5 kişiyseniz ya da başka oyunlarda da kullanıyorsanız değiştirmene gerek yok. Aranızda Mac veya Linux kullanan varsa Cubby şimdilik ona uymaz."],
        },
      ],
      faq: [
        ["Hamachi olmadan modlu Minecraft oynanır mı?", "Evet. Cubby'de modlu bir dünya açtığında arkadaşlarının ihtiyacı olan modlar, katılırken kendiliğinden kurulur."],
        ["TLauncher kullanan arkadaşım girebilir mi?", "Evet. Cubby oyunu TLauncher, Prism, Minecraft Launcher, CurseForge ya da Modrinth App ile açabilir."],
        ["Eski dünyamı taşıyabilir miyim?", "Evet. Cubby'de var olan bir dünyayı içeri aktarabilirsin. Yine de önce dünya klasörünün bir kopyasını al."],
      ],
    },
    en: {
      slug: "minecraft-without-hamachi",
      title: "How to play Minecraft with friends without Hamachi",
      h1: "How to play Minecraft with friends without Hamachi",
      desc: "Ways to play Minecraft with friends without installing Hamachi. When Cubby, e4mc or a rented server is the better choice, and when Hamachi is enough.",
      lede: "Hamachi has been the answer for years, but it isn't the only one. Your friends don't all have to join a virtual network, copy IPs and fight \"can't connect\". Here are the ways without it, and which one fits you.",
      sections: [
        {
          title: "What Hamachi does, and where it gets hard",
          text: ["Hamachi creates a virtual network that makes far-away computers look as if they were in the same house. It doesn't set up the Minecraft server; that part is still yours."],
          items: [
            "Everyone who plays has to install Hamachi and join the network.",
            "The free plan allows up to 5 computers per network.",
            "The server, Java and mods are set up by hand.",
            "If a firewall or driver problem comes up, it's on you to fix it.",
          ],
        },
        {
          title: "1. Cubby: send a code, they're in",
          text: ["Cubby sets up and runs the server on your computer. No IPs, no virtual network; your friend types a 6-character code."],
          steps: [
            "Install Cubby and create your world with \"New world\".",
            "Press \"Start and join\".",
            "Send your friends the code from \"Invite\".",
            "They type it into \"Join\" in Cubby. The game opens with the launcher they already use.",
          ],
        },
        {
          title: "2. e4mc: open your single-player world for now",
          text: ["e4mc is a Minecraft mod. When you press \"Open to LAN\" in a single-player world it gives you an address, and your friends join with it. Only you install it. The world closes when you leave the game."],
        },
        {
          title: "3. A rented server or Realms: always open",
          text: ["If the world should stay open while you're away, a rented server or Minecraft Realms fits better. Realms and most rented servers cost a monthly fee; free ones can have limits such as waiting in a queue."],
        },
        {
          title: "Hamachi and Cubby compared",
          table: {
            head: ["", "Hamachi", "Cubby"],
            rows: [
              ["Who sets up the server?", "You", "Cubby"],
              ["What does your friend do?", "Installs Hamachi, joins the network, types an IP", "Installs Cubby, types a code"],
              ["Mods", "Everyone installs them by hand", "Installed automatically on joining"],
              ["Player limit", "5 per network on the free plan", "The world's own player limit"],
              ["Other games", "Works with most", "Minecraft Java only"],
              ["System", "Windows, Mac, Linux", "Windows 10 and 11"],
            ],
          },
        },
        {
          title: "When is Hamachi enough?",
          text: ["If it's already installed and works, there are at most 5 of you, or you use it for other games too, there's no need to switch. If one of you is on Mac or Linux, Cubby doesn't fit them for now."],
        },
      ],
      faq: [
        ["Can we play modded Minecraft without Hamachi?", "Yes. When you open a modded world in Cubby, the mods your friends need install themselves as they join."],
        ["Can a friend who uses TLauncher join?", "Yes. Cubby can open the game with TLauncher, Prism, Minecraft Launcher, CurseForge or Modrinth App."],
        ["Can I bring my old world?", "Yes. You can import an existing world into Cubby. Make a copy of the world folder first anyway."],
      ],
    },
  },
];

const UI = {
  tr: {
    list: "Rehberler",
    listTitle: "Minecraft'ı arkadaşlarla oynama rehberleri",
    listDesc: "Arkadaşlarınla Minecraft oynamak için kısa ve sade rehberler: port açmadan sunucu kurma, Hamachi olmadan oynama.",
    updated: "Son güncelleme",
    faq: "Sık sorulanlar",
    more: "Diğer rehberler",
    ctaTitle: "Dünyanı bu akşam aç",
    ctaText: "Ücretsiz, açık kaynaklı. Windows 10 ve 11.",
    cta: "Cubby'yi indir",
    note: "Bu rehberi Cubby'yi yapanlar yazdı. Adı geçen öteki programlar sahiplerine aittir; koşulları değişebilir.",
  },
  en: {
    list: "Guides",
    listTitle: "Guides to playing Minecraft with friends",
    listDesc: "Short, plain guides to playing Minecraft with friends: hosting without port forwarding, playing without Hamachi.",
    updated: "Last updated",
    faq: "Frequently asked",
    more: "Other guides",
    ctaTitle: "Open your world tonight",
    ctaText: "Free and open source. Windows 10 and 11.",
    cta: "Download Cubby",
    note: "This guide was written by the makers of Cubby. Other programs named here belong to their owners, and their terms can change.",
  },
};

const STYLE = `${PROSE_STYLE}
.guide{max-width:calc(820px + 2 * var(--m))}
.guide h1{font-size:clamp(34px,4.6vw,56px);line-height:1.05;text-wrap:balance}
.guide h2{margin-top:34px;font-size:26px;letter-spacing:-.02em}
.guide h3{margin-top:10px;font-size:18px}
.guide ol{display:grid;gap:12px;margin:0;padding:0;list-style:none;counter-reset:s}
.guide ol li{display:grid;grid-template-columns:34px 1fr;gap:14px;align-items:center;counter-increment:s;color:var(--text)}
.guide ol li::before{content:counter(s);display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:var(--surface-2);font-weight:700}
.guide .tw{overflow-x:auto;border-radius:16px;background:var(--surface)}
.guide table{width:100%;min-width:560px;border-collapse:collapse;font-size:15.5px;line-height:1.45}
.guide th,.guide td{padding:14px 18px;text-align:left;vertical-align:top}
.guide thead th{color:var(--text-2);font-weight:600}
.guide tbody tr{border-top:1px solid rgba(255,255,255,.07)}
.guide tbody th{font-weight:650}
.guide td{color:var(--text-2)}
.guide .gcta{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:18px;margin-top:34px;padding:26px 28px;border-radius:20px;background:var(--surface)}
.guide .gcta b{display:block;font-size:21px}
.guide .gcta .btn{color:var(--on-primary)}
.glist{display:grid;gap:12px;margin-top:10px}
.prose .glist a{display:block;padding:22px 24px;border-radius:18px;background:var(--surface);color:var(--text);transition:background .15s}
.prose .glist a:hover{background:var(--surface-2)}
.glist b{display:block;font-size:19px}
.glist span{display:block;margin-top:4px;color:var(--text-2);font-size:15.5px}
`;

const pathOf = (g: Guide, lang: Lang) => `${GUIDES_PATH[lang]}/${g[lang].slug}`;
const altOf = (g: Guide): AltPaths => ({ tr: pathOf(g, "tr"), en: pathOf(g, "en") });

const cards = (lang: Lang, list: Guide[]) =>
  `<div class="glist">${list.map((g) => `<a href="${pathOf(g, lang)}"><b>${e(g[lang].h1)}</b><span>${e(g[lang].desc)}</span></a>`).join("")}</div>`;

function sectionHtml(s: Section): string {
  const li = (l: string[]) => l.map((x) => `<li>${e(x)}</li>`).join("");
  const table = s.table
    ? `<div class="tw"><table><thead><tr>${s.table.head.map((h) => (h ? `<th scope="col">${e(h)}</th>` : "<td></td>")).join("")}</tr></thead><tbody>${s.table.rows
        .map(([h, ...r]) => `<tr><th scope="row">${e(h)}</th>${r.map((c) => `<td>${e(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table></div>`
    : "";
  return `<h2>${e(s.title)}</h2>${(s.text ?? []).map((p) => `<p>${e(p)}</p>`).join("")}${s.steps ? `<ol>${li(s.steps)}</ol>` : ""}${
    s.items ? `<ul>${li(s.items)}</ul>` : ""
  }${table}`;
}

/** Bilinmeyen ad için null (404). */
export function guidePage(lang: Lang, slug: string, origin: string, user: HeaderUser = null): string | null {
  const g = GUIDES.find((x) => x[lang].slug === slug);
  if (!g) return null;
  const t = g[lang];
  const u = UI[lang];
  const path = pathOf(g, lang);
  const day = new Intl.DateTimeFormat(lang === "tr" ? "tr-TR" : "en-GB", { dateStyle: "long", timeZone: "UTC" }).format(new Date(g.updated));
  const others = GUIDES.filter((x) => x !== g);
  return documentHtml(
    {
      lang,
      head: { title: `${t.title} • Cubby`, desc: t.desc, url: origin + path, image: `${origin}/site/onizleme-${lang}.jpg`, large: true },
      path,
      alt: altOf(g),
      header: { user },
      style: STYLE,
      ld: [
        {
          "@context": "https://schema.org",
          "@type": "Article",
          headline: t.h1,
          description: t.desc,
          inLanguage: lang,
          dateModified: g.updated,
          mainEntityOfPage: origin + path,
          image: `${origin}/site/onizleme-${lang}.jpg`,
          author: { "@type": "Organization", name: "Cubby", url: `${origin}/` },
        },
        {
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: u.list, item: origin + GUIDES_PATH[lang] },
            { "@type": "ListItem", position: 2, name: t.h1 },
          ],
        },
      ],
    },
    `<main class="prose guide">
<small><a href="${GUIDES_PATH[lang]}">${e(u.list)}</a> · ${e(u.updated)}: <time datetime="${g.updated}">${e(day)}</time></small>
<h1>${e(t.h1)}</h1>
<p>${e(t.lede)}</p>
${t.sections.map(sectionHtml).join("\n")}
<h2>${e(u.faq)}</h2>
${t.faq.map(([q, a]) => `<h3>${e(q)}</h3><p>${e(a)}</p>`).join("\n")}
<div class="gcta"><div><b>${e(u.ctaTitle)}</b><small>${e(u.ctaText)}</small></div><a class="btn" href="${DOWNLOAD_PATH}">${e(u.cta)}</a></div>
<h2>${e(u.more)}</h2>
${cards(lang, others)}
<small>${e(u.note)}</small>
</main>`,
  );
}

export function guidesPage(lang: Lang, origin: string, user: HeaderUser = null): string {
  const u = UI[lang];
  return documentHtml(
    {
      lang,
      head: { title: `${u.listTitle} • Cubby`, desc: u.listDesc, url: origin + GUIDES_PATH[lang], image: `${origin}/site/onizleme-${lang}.jpg`, large: true },
      path: GUIDES_PATH[lang],
      alt: GUIDES_PATH,
      header: { user },
      style: STYLE,
    },
    `<main class="prose guide">
<h1>${e(u.listTitle)}</h1>
<p>${e(u.listDesc)}</p>
${cards(lang, GUIDES)}
</main>`,
  );
}

/** Aranabilir her sayfa, iki dildeki adresleriyle. */
export function sitemapXml(origin: string): string {
  const pages: { alt: AltPaths; updated?: string }[] = [
    ...LOCALIZED_PATHS.map((p) => ({ alt: altPaths(p)! })),
    { alt: GUIDES_PATH },
    ...GUIDES.map((g) => ({ alt: altOf(g), updated: g.updated })),
  ];
  const links = (a: AltPaths) =>
    (["tr", "en"] as const).map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="${e(origin + a[l])}"/>`).join("") +
    `<xhtml:link rel="alternate" hreflang="x-default" href="${e(origin + a.en)}"/>`;
  const urls = pages.flatMap((p) =>
    (["en", "tr"] as const).map((l) => `<url><loc>${e(origin + p.alt[l])}</loc>${p.updated ? `<lastmod>${p.updated}</lastmod>` : ""}${links(p.alt)}</url>`),
  );
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}
