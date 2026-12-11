/**
 * İki aşamalı kurulumun yayını (dosyalar GitHub'da `installer` etiketli sürümde durur):
 *
 *   bun run release:setup-ui [--dry]   2. aşama: CubbySetupUI.exe (Cubby'nin kendi arayüzüyle kurulum)
 *   bun run release:setup [--dry]      1. aşama: CubbySetup.exe (sitedeki sabit indirici)
 *
 * 2. aşama güncelleme anahtarıyla (`%USERPROFILE%\.cubby\updater.key`) imzalanır ve `.sig`'iyle yüklenir;
 * sitenin `/api/setup-ui` ucu ikisini birlikte verir. Tarayıcıdan inmediği için SmartScreen ona bakmaz:
 * arayüzdeki her düzeltmede istendiği kadar çalıştırılabilir.
 *
 * DİKKAT (1. aşama): Windows SmartScreen itibarı CubbySetup.exe'de birikir. Dosya her değiştiğinde
 * (yeniden derleme dahil) itibar sıfırlanır. Yalnız indiricinin sabitleri (uç adresi, açık anahtar,
 * izinli indirme yeri) ya da kendisi gerçekten değiştiğinde çalıştır. Cubby'nin yeni sürümleri ve
 * arayüz değişiklikleri için gerekmez.
 *
 * İlk yayında sıra: release:setup-ui, release:setup, sitenin yayını; sonra CubbySetup.exe bir kez
 * Microsoft'a "yazılım geliştiricisi" olarak gönderilir (docs/YAYIN.md).
 */

import { copyFileSync, existsSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = join(import.meta.dir, "..");
const INSTALLER = join(ROOT, "installer");
const TAG = "installer";
const ui = process.argv.includes("--ui");
const dry = process.argv.includes("--dry");
const NAME = ui ? "CubbySetupUI.exe" : "CubbySetup.exe";

function die(msg: string): never {
  console.error(`\n✗ ${msg}`);
  process.exit(1);
}

function step(cmd: string, args: string[], cwd = ROOT, env: NodeJS.ProcessEnv = process.env) {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit", env });
  if (r.status !== 0) die(`${cmd} ${args.join(" ")} başarısız`);
}

// 2. aşama imzalanacak: anahtar baştan yoksa boşuna derleme.
const keyFile = join(homedir(), ".cubby", "updater.key");
const passFile = join(homedir(), ".cubby", "updater.key.password");
if (ui && !existsSync(keyFile)) die(`İmza anahtarı yok: ${keyFile} (docs/YAYIN.md)`);

step("cargo", ["test"], INSTALLER);
step("cargo", ["build", "--release", "--bin", ui ? "CubbySetupUI" : "CubbySetup"], INSTALLER);
const built = join(INSTALLER, "target/release", NAME);
if (!existsSync(built)) die(`Derlenen dosya yok: ${built}`);
const out = join(INSTALLER, "target", NAME);
copyFileSync(built, out);
console.log(`\n✓ Derlendi: ${out} (${(statSync(out).size / 1024 / 1024).toFixed(1)} MB)`);

const files = [out];
if (ui) {
  // Anahtar komut satırında değil ortamda: işlem listesinde ve geçmişte görünmez.
  const env = {
    ...process.env,
    TAURI_SIGNING_PRIVATE_KEY: readFileSync(keyFile, "utf8"),
    TAURI_SIGNING_PRIVATE_KEY_PASSWORD: existsSync(passFile) ? readFileSync(passFile, "utf8").trim() : "",
  };
  step("bun", ["run", "tauri", "signer", "sign", out], ROOT, env);
  const sig = `${out}.sig`;
  if (!existsSync(sig)) die(`İmza dosyası çıkmadı: ${sig}`);
  files.push(sig);
  console.log(`✓ İmzalandı: ${sig}`);
}

if (dry) {
  console.log("--dry: yükleme yapılmadı.");
  process.exit(0);
}

// Etiketli sürüm yoksa oluştur (sürüm seçiminde sayılmaz: etiket sürüm numarası değil).
const exists = spawnSync("gh", ["release", "view", TAG], { cwd: ROOT, stdio: "ignore" }).status === 0;
if (!exists) {
  step("gh", [
    "release", "create", TAG, "--title", "Cubby kurulum (indirici)", "--notes",
    "Sitedeki indirme düğmesinin verdiği küçük indirici ve Cubby'nin kurulum arayüzü. Son sürümü indirir, imzasını doğrular ve kurar. / The small installer behind the website's download button and Cubby's setup screens: it downloads the latest Cubby, verifies its signature and installs it.",
    "--latest=false",
  ]);
}
step("gh", ["release", "upload", TAG, ...files, "--clobber"]);
console.log(
  ui
    ? "\n✓ CubbySetupUI.exe yüklendi. Site 5 dk içinde yenisini vermeye başlar."
    : "\n✓ CubbySetup.exe yüklendi. İtibar bu dosyada yeniden birikmeye başlar.",
);
