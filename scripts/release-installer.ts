/**
 * Sabit indirici kurulum: `bun run release:installer [--dry]`
 *
 * `installer/`'ı derler ve GitHub'da `installer` etiketli sürüme `CubbySetup.exe` olarak yükler.
 * Sitedeki `/download/windows` her zaman bu dosyaya gider.
 *
 * DİKKAT: Windows SmartScreen itibarı bu dosyada birikir. Dosya her değiştiğinde (yeniden derleme
 * dahil) itibar sıfırlanır. Yalnız indirici gerçekten değiştiğinde çalıştır. Cubby'nin yeni
 * sürümleri için bunu çalıştırmak gerekmez: indirici son sürümü kendisi bulur.
 *
 * İlk yayında sıra: önce bu betik (dosya yerinde olsun), sonra sitenin yayını. Yüklendikten sonra
 * dosyayı bir kez Microsoft'a "yazılım geliştiricisi" olarak gönder (docs/YAYIN.md).
 */

import { copyFileSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = join(import.meta.dir, "..");
const TAG = "installer";
const dry = process.argv.includes("--dry");

function step(cmd: string, args: string[], cwd = ROOT) {
  const r = spawnSync(cmd, args, { cwd, stdio: "inherit" });
  if (r.status !== 0) {
    console.error(`\n✗ ${cmd} ${args.join(" ")} başarısız`);
    process.exit(1);
  }
}

step("cargo", ["test"], join(ROOT, "installer"));
step("cargo", ["build", "--release"], join(ROOT, "installer"));
const built = join(ROOT, "installer/target/release/CubbySetup.exe");
if (!existsSync(built)) {
  console.error(`\n✗ Derlenen dosya yok: ${built}`);
  process.exit(1);
}
const out = join(ROOT, "installer/target/CubbySetup.exe");
copyFileSync(built, out);
console.log(`\n✓ Derlendi: ${out} (${(statSync(out).size / 1024 / 1024).toFixed(1)} MB)`);

if (dry) {
  console.log("--dry: yükleme yapılmadı.");
  process.exit(0);
}

// Etiketli sürüm yoksa oluştur (sürüm seçiminde sayılmaz: etiket sürüm numarası değil).
const exists = spawnSync("gh", ["release", "view", TAG], { cwd: ROOT, stdio: "ignore" }).status === 0;
if (!exists) {
  step("gh", ["release", "create", TAG, "--title", "Cubby kurulum (indirici)", "--notes",
    "Sitedeki indirme düğmesinin verdiği küçük indirici. Cubby'nin son sürümünü indirir, imzasını doğrular ve kurar. / The small installer behind the website's download button: it downloads the latest Cubby, verifies its signature and installs it.",
    "--latest=false"]);
}
step("gh", ["release", "upload", TAG, out, "--clobber"]);
console.log("\n✓ CubbySetup.exe yüklendi. İtibar bu dosyada yeniden birikmeye başlar.");
