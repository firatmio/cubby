/**
 * Yeni sürümü Discord'da Cubby adıyla duyurur: #releases'te İngilizce, Türkçe oyuncuların kanalında Türkçe.
 * `release.ts` yükleme bitince çağırır.
 *
 * Elle: `bun scripts/discord.ts <etiket> [en|tr]` (notlar GitHub Releases'tan okunur; dil yazılırsa yalnız o
 * kanala gider). `--dry` göndermez, metni yazar.
 * Webhook adresleri gizlidir: %USERPROFILE%\.cubby\discord-webhook ve discord-webhook-tr.
 */

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { notesIn, shortNotes } from "../web/lib/notes.js";

const ROOT = join(import.meta.dir, "..");
const REPO = "firatmio/cubby";
const GREEN = 0x6cc04a;
const IS_COMPONENTS_V2 = 1 << 15;

type Lang = "en" | "tr";

/** Her dilin kanalı ayrı; adresi olmayan kanal atlanır. */
const CHANNELS: Record<Lang, { file: string; env: string }> = {
  en: { file: "discord-webhook", env: "CUBBY_DISCORD_WEBHOOK" },
  tr: { file: "discord-webhook-tr", env: "CUBBY_DISCORD_WEBHOOK_TR" },
};

const T = {
  en: {
    news: "What's new",
    updates: "Already have Cubby? It updates itself.",
    download: "Download",
    all: "All release notes",
    page: "https://cubby.quacomes.com/download",
  },
  tr: {
    news: "Yenilikler",
    updates: "Cubby kuruluysa güncelleme kendiliğinden gelir.",
    download: "İndir",
    all: "Tüm yenilikler",
    page: "https://cubby.quacomes.com/tr/download",
  },
} as const;

export function announcement(version: string, notes: string, image: string, lang: Lang) {
  const t = T[lang];
  const text = (content: string) => ({ type: 10, content });
  const link = (label: string, url: string) => ({ type: 2, style: 5, label, url });
  return {
    username: "Cubby",
    flags: IS_COMPONENTS_V2,
    allowed_mentions: { parse: [] },
    components: [
      {
        type: 17,
        accent_color: GREEN,
        components: [
          { type: 12, items: [{ media: { url: `attachment://${image}` }, description: "Cubby" }] },
          text(`# Cubby ${version}`),
          text(`### ${t.news}\n${shortNotes(notesIn(lang, notes))}`),
          { type: 14, divider: true, spacing: 1 },
          text(t.updates),
          {
            type: 1,
            components: [
              link(t.download, t.page),
              link(t.all, `https://github.com/${REPO}/releases/tag/v${version}`),
            ],
          },
        ],
      },
    ],
  };
}

/** O dilin kanalına gönderir; olmazsa nedenini döndürür (adresi hiçbir yere yazmaz). */
async function send(version: string, notes: string, lang: Lang): Promise<string | null> {
  const { file, env } = CHANNELS[lang];
  const path = join(homedir(), ".cubby", file);
  const url = process.env[env] ?? (existsSync(path) ? readFileSync(path, "utf8").trim() : "");
  if (!url) return `webhook adresi yok (%USERPROFILE%\\.cubby\\${file})`;
  const image = "discord-release.jpg";
  try {
    const form = new FormData();
    form.set("payload_json", JSON.stringify(announcement(version, notes, image, lang)));
    const bytes = readFileSync(join(ROOT, ".github/assets", image));
    form.set("files[0]", new Blob([bytes], { type: "image/jpeg" }), image);
    const res = await fetch(`${url}?with_components=true&wait=true`, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
    return res.ok ? null : `Discord ${res.status}: ${(await res.text()).slice(0, 300)}`;
  } catch (e) {
    return e instanceof Error ? e.name : "gönderilemedi";
  }
}

/** Kanallara duyurur ve sonucu yazar; biri gitmezse öteki yine gider, sürüm yayını hiç durmaz. */
export async function announce(version: string, notes: string, langs: Lang[] = ["en", "tr"]): Promise<boolean> {
  let ok = true;
  for (const lang of langs) {
    const failed = await send(version, notes, lang);
    if (failed) ok = false;
    console.log(
      failed
        ? `! Discord duyurusu (${lang}) gitmedi: ${failed}\n  Yeniden: bun scripts/discord.ts v${version} ${lang}`
        : `✓ Discord'da duyuruldu (${lang}).`,
    );
  }
  return ok;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const tag = args.find((a) => /^v\d/.test(a));
  const lang = args.find((a): a is Lang => a === "en" || a === "tr");
  if (!tag) {
    console.error("Kullanım: bun scripts/discord.ts <etiket> [en|tr] [--dry]");
    process.exit(1);
  }
  const version = tag.replace(/^v/, "");
  const langs: Lang[] = lang ? [lang] : ["en", "tr"];
  const r = spawnSync("gh", ["release", "view", tag, "-R", REPO, "--json", "body", "--jq", ".body"], { encoding: "utf8" });
  if (r.status !== 0) {
    console.error(`✗ ${r.stderr}`);
    process.exit(1);
  }
  if (args.includes("--dry")) {
    for (const l of langs) console.log(JSON.stringify(announcement(version, r.stdout, "discord-release.jpg", l), null, 2));
    process.exit(0);
  }
  process.exit((await announce(version, r.stdout, langs)) ? 0 : 1);
}
