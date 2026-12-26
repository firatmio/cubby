/** `/discord`: Cubby hesabını Discord sunucusuna bağlama sayfası. */

import type { Account } from "./accounts.js";
import { action, err, page } from "./account-pages.js";
import { ACCOUNT_TEXT } from "./account-text.js";
import { GUILD_ID } from "./discord-ui.js";
import type { Lang } from "./i18n.js";
import { esc as e, DISCORD_URL } from "./theme.js";

const T = {
  tr: {
    title: "Discord'a bağla",
    lede: "Cubby hesabını Discord sunucumuza bağla; sana özel komutlar açılsın.",
    gets: ["/profil: profil kartın, istersen herkese", "/dünyalarım: dünyaların ve hangilerinin açık olduğu", "/görev ve /kredi: görevlerin ve kredin"],
    shows:
      "Bağlayınca sunucudakiler Discord hesabının hangi Cubby profiline ait olduğunu görebilir. Profilin gizliyse içeriği gizli kalır. Bu Discord hesabıyla Cubby'ye de girebilirsin.",
    connect: "Discord ile bağla",
    signIn: "Önce Cubby'ye gir ya da kaydol",
    soon: "Bağlama şu an kapalı. Birazdan tekrar dene.",
    done: (name: string) => `Bağlı: ${name}`,
    justDone: "Bağlandı. Tek adım kaldı.",
    roleTitle: "Son adım: rolünü al",
    role: ["Discord'da Cubby sunucusunu aç.", "Üstteki sunucu adına bas, Bağlantılı Roller'i seç.", "Cubby oyuncusu rolüne bas. Komutların açılır."],
    open: "Discord'u aç",
    join: "Sunucuda değil misin? Katıl",
    roleFailed: "Hesabın bağlandı ama Discord'a rol bilgisi gidemedi. Tekrar dene.",
    retry: "Tekrar dene",
    off: "Bağlantıyı kapat",
    offHint: "Kapatınca komutlar hemen durur ve kimse profilini Discord'dan bulamaz. Rolün Discord'da kalabilir; Discord ile giriş yöntemin de durur.",
    offDone: "Bağlantı kapatıldı.",
    denied: "Discord'da izin verilmedi, bir şey değişmedi.",
    taken: "Bu Discord hesabı başka bir Cubby hesabına bağlı. O hesapla gir ya da önce oradan kaldır.",
  },
  en: {
    title: "Connect to Discord",
    lede: "Connect your Cubby account to our Discord server to unlock your own commands.",
    gets: ["/profile: your profile card, for everyone if you like", "/myworlds: your worlds and which ones are open", "/quests and /credits: your quests and credits"],
    shows:
      "Once connected, people in the server can see which Cubby profile belongs to your Discord account. If your profile is private, its contents stay private. You can also sign in to Cubby with this Discord account.",
    connect: "Connect with Discord",
    signIn: "Sign in or sign up to Cubby first",
    soon: "Connecting is off right now. Try again in a while.",
    done: (name: string) => `Connected: ${name}`,
    justDone: "Connected. One step left.",
    roleTitle: "Last step: get your role",
    role: ["Open the Cubby server in Discord.", "Click the server name at the top and choose Linked Roles.", "Click the Cubby oyuncusu role. Your commands unlock."],
    open: "Open Discord",
    join: "Not in the server yet? Join",
    roleFailed: "Your account is connected, but the role details didn't reach Discord. Try again.",
    retry: "Try again",
    off: "Disconnect",
    offHint: "Commands stop right away and nobody can find your profile from Discord. The role may stay on Discord, and you can still sign in with Discord.",
    offDone: "Disconnected.",
    denied: "Permission wasn't given on Discord, so nothing changed.",
    taken: "This Discord account is connected to another Cubby account. Sign in with that one, or remove it there first.",
  },
} satisfies Record<Lang, Record<string, unknown>>;

export interface DiscordPageView {
  lang: Lang;
  origin: string;
  me: Account | null;
  /** Bağlı Discord'un adı. */
  linked: string | null;
  enabled: boolean;
  flash: string;
}

const STYLE = `
.dl-list{display:grid;gap:8px;margin:0;padding-left:20px;color:var(--text)}
.dl-list li{line-height:1.5}
.dl-list li::marker{color:var(--accent);font-weight:700}
.dl-end{display:grid;gap:10px;padding-top:16px;border-top:1px solid var(--line)}
.dl-end form{display:block}
.card .note a{color:var(--text);text-decoration:underline;text-underline-offset:3px}
`;

const list = (tag: "ul" | "ol", items: string[]) => `<${tag} class="dl-list">${items.map((x) => `<li>${e(x)}</li>`).join("")}</${tag}>`;

export function discordPage(v: DiscordPageView): string {
  const t = T[v.lang];
  const go = (label: string) => `<a class="btn primary full" href="/discord/start">${e(label)}</a>`;
  const note =
    v.flash === "off"
      ? `<p class="ok" role="status">${e(t.offDone)}</p>`
      : v.flash === "denied" || v.flash === "taken"
        ? `<p class="err" role="alert">${e(t[v.flash])}</p>`
        : v.flash === "norole"
          ? `<p class="err" role="alert">${e(t.roleFailed)}</p>`
          : v.flash === "linked"
            ? `<p class="ok" role="status">${e(t.justDone)}</p>`
            : v.flash
              ? err(ACCOUNT_TEXT[v.lang], v.flash)
              : "";
  const body = v.linked
    ? `<p>${e(t.done(v.linked))}</p>${v.flash === "norole" ? go(t.retry) : ""}
<h2>${e(t.roleTitle)}</h2>
${list("ol", t.role)}
<a class="btn full${v.flash === "norole" ? "" : " primary"}" href="https://discord.com/channels/${GUILD_ID}">${e(t.open)}</a>
<p class="note"><a href="${DISCORD_URL}">${e(t.join)}</a></p>
<div class="dl-end"><p class="note">${e(t.offHint)}</p>
<form method="post" action="${action("discord.off")}"><button class="btn small ghost" type="submit">${e(t.off)}</button></form></div>`
    : `<p>${e(t.lede)}</p>
${list("ul", t.gets)}
<p class="note">${e(t.shows)}</p>
${v.enabled ? go(v.me ? t.connect : t.signIn) : `<p class="note">${e(t.soon)}</p>`}`;
  return page({ ...v, path: "/discord" }, t.title, `<section class="card"><h1>${e(t.title)}</h1>${note}${body}</section>`, undefined, true, STYLE);
}
