/**
 * Yeni sürümü Discord'daki #sürümler kanalında Cubby adıyla duyurur. `release.ts` yükleme bitince çağırır.
 *
 * Elle: `bun scripts/discord.ts <etiket>` (notlar GitHub Releases'tan okunur).
 * Webhook adresi gizlidir: %USERPROFILE%\.cubby\discord-webhook ya da CUBBY_DISCORD_WEBHOOK.
 */

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = join(import.meta.dir, "..");
const REPO = "firatmio/cubby";
const GREEN = 0x6cc04a;
const IS_COMPONENTS_V2 = 1 << 15;

/** Tek paragraf yazılmış notları cümle cümle maddeler; satırlara bölünmüş notlara dokunmaz. */
export function bullets(notes: string): string {
  const text = notes.trim();
  if (text.includes("\n")) return text;
  return text
    .split(/(?<=[.!])\s+(?=\p{Lu})/u)
    .map((s) => `- ${s}`)
    .join("\n");
}

export function announcement(version: string, notes: string, image: string) {
  const list = bullets(notes);
  // Discord bir mesajda en çok 4000 karakter alıyor; uzunsa tam satırdan kesilir, devamı "Tüm yenilikler"de.
  const body = list.length <= 3000 ? list : `${list.slice(0, list.lastIndexOf("\n", 3000))}\n- …`;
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
          text(`### Yenilikler\n${body}`),
          { type: 14, divider: true, spacing: 1 },
          text(
            "Cubby kuruluysa güncelleme kendiliğinden gelir.\n-# A new version of Cubby is out. If you already have it, it updates itself.",
          ),
          {
            type: 1,
            components: [
              link("İndir", "https://cubby.quacomes.com/download"),
              link("Tüm yenilikler", `https://github.com/${REPO}/releases/tag/v${version}`),
            ],
          },
        ],
      },
    ],
  };
}

/** Duyurur; olmazsa nedenini döndürür (sürüm yayınını asla durdurmaz, adresi hiçbir yere yazmaz). */
export async function announce(version: string, notes: string): Promise<string | null> {
  const file = join(homedir(), ".cubby", "discord-webhook");
  const url = process.env.CUBBY_DISCORD_WEBHOOK ?? (existsSync(file) ? readFileSync(file, "utf8").trim() : "");
  if (!url) return "webhook adresi yok (%USERPROFILE%\\.cubby\\discord-webhook)";
  const image = "discord-release.jpg";
  try {
    const form = new FormData();
    form.set("payload_json", JSON.stringify(announcement(version, notes, image)));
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

if (import.meta.main) {
  const tag = process.argv[2];
  if (!tag) {
    console.error("Kullanım: bun scripts/discord.ts <etiket>");
    process.exit(1);
  }
  const r = spawnSync("gh", ["release", "view", tag, "-R", REPO, "--json", "body", "--jq", ".body"], { encoding: "utf8" });
  const error = r.status === 0 ? await announce(tag.replace(/^v/, ""), r.stdout) : r.stderr;
  console.log(error ? `✗ ${error}` : "✓ Discord'da duyuruldu.");
  process.exit(error ? 1 : 0);
}
