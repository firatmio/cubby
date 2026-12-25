/**
 * Discord botunun komutlarını Cubby sunucusuna, "Cubby oyuncusu" rolünün koşulunu da Discord'a kaydeder
 * (`web/lib/discord-ui.ts` › COMMANDS, ROLE_METADATA). Komut adı,
 * açıklaması ya da seçeneği değişince bir kez çalıştırılır: `bun scripts/discord-commands.ts`
 *
 * Bot anahtarı gizlidir ve yalnız burada okunur: %USERPROFILE%\.cubby\discord-bot-token
 */

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { COMMANDS, GUILD_ID, ROLE_METADATA } from "../web/lib/discord-ui.js";

const API = "https://discord.com/api/v10";
const file = join(homedir(), ".cubby", "discord-bot-token");
const token = existsSync(file) ? readFileSync(file, "utf8").replace(/^\uFEFF/, "").trim() : "";
if (!token) {
  console.error("Bot anahtarı yok: %USERPROFILE%\\.cubby\\discord-bot-token");
  process.exit(1);
}
const headers = { authorization: `Bot ${token}`, "content-type": "application/json" };

const me = await fetch(`${API}/applications/@me`, { headers });
if (!me.ok) {
  console.error(`✗ Discord anahtarı kabul etmedi (${me.status}).`);
  process.exit(1);
}
const app = (await me.json()) as { id: string; name: string };
const res = await fetch(`${API}/applications/${app.id}/guilds/${GUILD_ID}/commands`, {
  method: "PUT",
  headers,
  body: JSON.stringify(COMMANDS),
});
if (!res.ok) {
  console.error(`✗ Discord ${res.status}: ${(await res.text()).slice(0, 600)}`);
  process.exit(1);
}
const saved = (await res.json()) as { name: string }[];
console.log(`✓ ${app.name}: ${saved.map((c) => `/${c.name}`).join(", ")} kaydedildi.`);

const role = await fetch(`${API}/applications/${app.id}/role-connections/metadata`, {
  method: "PUT",
  headers,
  body: JSON.stringify(ROLE_METADATA),
});
if (!role.ok) {
  console.error(`✗ Rol koşulu: Discord ${role.status}: ${(await role.text()).slice(0, 600)}`);
  process.exit(1);
}
console.log("✓ Rol koşulu kaydedildi.");
