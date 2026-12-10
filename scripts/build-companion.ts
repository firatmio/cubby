/**
 * Oyun içi Cubby: eşlikçi modu derler ve jar'ı uygulamaya gömülsün diye
 * `src-tauri/resources/companion/`'a koyar (`cubby.jar` + hangi Minecraft sürümü için olduğu).
 * Java 25+ gerekir (`JAVA_HOME` ya da PATH). Jar repo'ya girmez.
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const MOD = join(ROOT, "companion");
const OUT = join(ROOT, "src-tauri", "resources", "companion");

const gradlew = join(MOD, process.platform === "win32" ? "gradlew.bat" : "gradlew");
const win = process.platform === "win32";
// Windows'ta .bat yalnız kabukla çalışır; yol boşluk içerebilir.
const r = spawnSync(win ? `"${gradlew}"` : gradlew, ["build", "--console=plain"], { cwd: MOD, stdio: "inherit", shell: win });
if (r.status !== 0) {
  console.error("✗ Eşlikçi mod derlenemedi.");
  process.exit(r.status ?? 1);
}

const props = Object.fromEntries(
  readFileSync(join(MOD, "gradle.properties"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l.includes("=") && !l.startsWith("#"))
    .map((l) => [l.slice(0, l.indexOf("=")).trim(), l.slice(l.indexOf("=") + 1).trim()]),
);
const mc = props.minecraft_version;
const version = props.version;
const libs = join(MOD, "build", "libs");
const jar = readdirSync(libs).find((f) => f === `cubby-${mc}-${version}.jar`);
if (!mc || !jar) {
  console.error(`✗ Jar bulunamadı (${libs}).`);
  process.exit(1);
}
mkdirSync(OUT, { recursive: true });
copyFileSync(join(libs, jar), join(OUT, "cubby.jar"));
writeFileSync(join(OUT, "minecraft.txt"), `${mc}\n`);
console.log(`✓ ${jar} → src-tauri/resources/companion/cubby.jar (Minecraft ${mc})`);
