/**
 * #hoş-geldin kanalına "Cubby hesabını bağla" kartını koyar: `bun scripts/discord-link-card.ts`
 * Bir kez çalıştırılır; metin değişince eski kart Discord'dan silinip yeniden gönderilir.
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
        { type: 10, content: "## Cubby hesabını bağla" },
        {
          type: 10,
          content:
            "Bağlarsan profilini burada gösterebilir, dünyalarını, görevlerini ve kredini komutlarla görebilirsin. Hesabın yoksa aynı sayfada açarsın.\nİstemezsen geç; sunucunun geri kalanı herkese açık.",
        },
        { type: 10, content: "-# Connect your Cubby account to unlock your own commands here. It's optional." },
        { type: 1, components: [{ type: 2, style: 5, label: "Hesabını bağla", url: "https://cubby.quacomes.com/discord" }] },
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
  const res = await fetch(`${url}?with_components=true&wait=true`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(card),
  }).catch(() => null);
  if (!res?.ok) {
    console.error(`✗ Discord ${res?.status ?? "yanıt vermedi"}`);
    process.exit(1);
  }
  console.log("✓ Kart #hoş-geldin kanalında.");
}
