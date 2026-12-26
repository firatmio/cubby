/**
 * #welcome kanalına "Connect your Cubby account" kartını koyar: `bun scripts/discord-link-card.ts`
 * Bir kez çalıştırılır. Metin değişince duran kart yerinde güncellenir:
 * `bun scripts/discord-link-card.ts <mesaj bağlantısı>`.
 *
 * Kanalın webhook adresi gizlidir: %USERPROFILE%\.cubby\discord-welcome-webhook
 */

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const card = {
  username: "Cubby",
  flags: 1 << 15,
  allowed_mentions: { parse: [] },
  components: [
    {
      type: 17,
      accent_color: 0x6cc04a,
      components: [
        { type: 10, content: "## Connect your Cubby account" },
        {
          type: 10,
          content:
            "Connect it to show your profile here and check your worlds, quests and credits with commands. No account yet? You can create one on the same page.\nIt's optional; the rest of the server is open to everyone.",
        },
        { type: 1, components: [{ type: 2, style: 5, label: "Connect account", url: "https://cubby.quacomes.com/discord" }] },
      ],
    },
  ],
};

if (import.meta.main) {
  const file = join(homedir(), ".cubby", "discord-welcome-webhook");
  const url = existsSync(file) ? readFileSync(file, "utf8").replace(/^\uFEFF/, "").trim() : "";
  if (!url) {
    console.error("Webhook adresi yok: %USERPROFILE%\\.cubby\\discord-welcome-webhook");
    process.exit(1);
  }
  const link = process.argv[2];
  const message = link && /\/(\d+)$/.exec(link)?.[1];
  if (link && !message) {
    console.error("Mesaj bağlantısı okunamadı.");
    process.exit(1);
  }
  const res = await fetch(`${url}${message ? `/messages/${message}` : ""}?with_components=true&wait=true`, {
    method: message ? "PATCH" : "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(card),
  }).catch(() => null);
  if (!res?.ok) {
    console.error(`✗ Discord ${res?.status ?? "yanıt vermedi"}`);
    process.exit(1);
  }
  console.log(message ? "✓ Kart güncellendi." : "✓ Kart #welcome kanalında.");
}
