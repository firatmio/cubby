# Yayın ve otomatik güncelleme

Cubby kendini Tauri'nin güncelleyicisiyle günceller. Kurulu uygulama
`https://cubby.quacomes.com/api/update` adresine sorar (kod: `web/api/update.ts`). Bu uç, GitHub
Releases'tan kanala göre en yeni sürümü bulur ve imzasıyla birlikte verir. Paket imzalı olduğu için
yalnız bizim anahtarımızla imzalanmış güncellemeler kurulur.

## İmza anahtarı (bir kere)

Anahtar 2026-10-17'de üretildi:

| Dosya | Ne |
| --- | --- |
| `%USERPROFILE%\.cubby\updater.key` | Gizli anahtar (**repoya girmez**) |
| `%USERPROFILE%\.cubby\updater.key.password` | Parolası |
| `%USERPROFILE%\.cubby\updater.key.pub` | Açık anahtar; `src-tauri/tauri.conf.json` › `plugins.updater.pubkey` |

**İkisini de bir parola yöneticisine yedekle.** Gizli anahtar ya da parolası kaybolursa kurulu
Cubby'ler bir daha güncellenemez; herkesin yeni bir kurulumu elle indirmesi gerekir.

Yeni bilgisayarda yayın yapacaksan bu üç dosyayı aynı klasöre koy.

## Oyun içi Cubby (eşlikçi mod)

Sürüm betiği, Tauri derlemesinden önce `bun run build:companion` ile `companion/` modunu derler ve
jar'ı uygulamaya gömer (`src-tauri/resources/companion/`, repoya girmez). Bunun için **Java 25+**
gerekir (`JAVA_HOME` ya da PATH). Jar'sız derlenen Cubby'de oyun içi Cubby kapalıdır.

Yeni bir Minecraft sürümünde `companion/gradle.properties`'teki sürümler güncellenir; mod yalnız
derlendiği Minecraft sürümündeki dünyalara eklenir.

## Yeni sürüm

```bash
bun run release 0.2.0-beta.2 --beta --notes "What changed." --notes-tr "Neler değişti."
```

- `--beta` → GitHub'da **pre-release**; yalnız deneme kanalındakiler alır.
- Kararlı sürüm için `--beta` olmadan: `bun run release 0.2.0 --notes …`.
- `--notes`: İngilizce notlar, zorunlu. `--notes-tr`: Türkçesi; verilmezse önceki etiketten bu yana commit
  başlıklarından oluşur (`docs:`/`chore:` olanlar hariç). GitHub'da tek metin durur: önce İngilizce, `### Türkçe`
  başlığının altında Türkçe. Uygulama ("Neler yeni") ve bot (`/sürüm`) kendi dilindekini gösterir
  (`web/lib/notes.ts`); 0.3.0-alpha.4.5 ve öncesi ikisini alt alta gösterir.
- `--dry`: yalnız derler; commit, push ve yükleme yapmaz.

Komut sırasıyla:
1. Çalışma alanının temiz olduğuna, sürümün yeni olduğuna ve `main`'de olduğuna bakar.
2. Sürümü üç dosyaya yazar.
3. Derler ve imzalar. Microsoft girişi kapalıdır (plan A).
4. `chore: <sürüm> sürümü` commit'ini atar, `v<sürüm>` etiketini koyar ve push eder.
5. Kurulum dosyasını ve imzasını GitHub Releases'a yükler.
6. Yenilikleri Discord'a gönderir (`scripts/discord.ts`): `#releases`'e İngilizce, `#sürümler`'e Türkçe
   (Discord'a katılırken Türkçe seçen yalnız `#sürümler`'i görür). Webhook adresleri gizlidir ve repo dışındadır (`%USERPROFILE%\.cubby\discord-webhook` ve
   `discord-webhook-tr`); biri yoksa o kanal atlanır. Gitmezse yayın yine geçerlidir; yalnız o kanala yeniden:
   `bun scripts/discord.ts v<sürüm> en` ya da `tr`. `--dry` göndermeden metni yazar.

Uç 5 dakika önbelleklidir; kurulu uygulamalar açılıştan 20 sn sonra ve 6 saatte bir bakar.

## İndirici kurulum (CubbySetup.exe ve CubbySetupUI.exe)

Sitedeki indirme düğmesi (`/download/windows`) her zaman aynı küçük dosyayı verir. Kurulum iki
aşamalıdır; iki dosya da GitHub'da `installer` etiketli sürümde durur:

1. `CubbySetup.exe` (sabit indirici): sitenin `/api/setup-ui` ucundan arayüz programını öğrenir,
   indirir, güncelleme anahtarıyla imzasını doğrular ve çalıştırır. Hızlı bağlantıda hiç pencere
   açmaz. Windows SmartScreen'in "bilinmeyen yayımcı" itibarı bu dosyada birikir.
2. `CubbySetupUI.exe` (Cubby'nin kendi kurulum ekranları): `/api/latest`'ten son sürümü indirir,
   doğrular, NSIS kurulumunu sessizce (`/S`) çalıştırır, Cubby'yi açar. Cubby açıksa kapatılmasını
   bekler (kendisi kapatmaz). Tarayıcıdan inmediği için SmartScreen ona bakmaz; istendiği kadar
   değiştirilebilir.

Tam kurulum dosyası `/download/windows/full`'da durur.

```powershell
bun run release:setup-ui --dry   # arayüzü derler ve imzalar, yüklemez
bun run release:setup-ui         # derler, imzalar, .sig'iyle installer sürümüne yükler
bun run release:setup --dry      # sabit indiriciyi derler, yüklemez
bun run release:setup            # sabit indiriciyi derler ve yükler
```

- `release:setup-ui`: arayüzdeki her değişiklikte çalıştırılabilir; site 5 dk içinde yenisini verir.
- `release:setup`: yalnız indiricinin kendisi ya da sabitleri (uç adresi, açık anahtar, izinli indirme
  yeri) değiştiğinde. Dosya her değiştiğinde (yeniden derleme dahil) itibar sıfırlanır.
- İlk yayında sıra: `release:setup-ui`, `release:setup`, sonra site yayını (yoksa düğme boş dosyaya
  gider).
- Yükledikten sonra bir kez: `CubbySetup.exe`'yi Microsoft Security Intelligence'ın dosya gönderme
  sayfasına "Software developer" seçeneğiyle gönder ve SmartScreen uyarısının kaldırılmasını iste.
  Dosya değişmediği sürece bunu tekrarlamak gerekmez.
- Yerel deneme (yalnız hata ayıklama derlemesi; yayın derlemesinde adresler ve anahtar sabittir):
  `CUBBY_SETUP_UI_ENDPOINT`, `CUBBY_SETUP_ENDPOINT`, `CUBBY_SETUP_ALLOW` ve `CUBBY_SETUP_PUBKEY`
  ile iki aşama yerel bir uca ve test anahtarına yönlendirilebilir. `cargo run --example fake_setup`
  hiçbir şey kurmayan sahte bir kurulum verir; `CubbySetupUI.exe --render-screens <klasör>` ekranları
  PNG'ye yazar.

## Kaldırma (CubbyUninstall.exe)

Windows'un "Uygulamalar" listesinden Cubby kaldırılırken Cubby'nin kendi ekranı açılır; işi yine
Tauri'nin NSIS kaldırıcısı yapar.

- `CubbyUninstall.exe` kurulum klasörünün kökünde durur. `tauri.conf.json` › `bundle.resources`
  onu `installer/target/release/`'den alır. `beforeBuildCommand` ve `beforeDevCommand` önce
  `bun run build:uninstaller` ile derler; ayrıca bir şey yapmak gerekmez, dosya imzalı NSIS
  paketinin içinde gelir.
- `src-tauri/windows/hooks.nsh` (`NSIS_HOOK_POSTINSTALL`) kayıt defterindeki `UninstallString`'i
  `CubbyUninstall.exe`'ye, `QuietUninstallString`'i `uninstall.exe /S`'ye çevirir. Her kurulumda ve
  güncellemede yeniden yazılır.
- Akış: kurulum klasöründen açılınca kendini `%TEMP%`'e kopyalar, oradan `--dir <klasör>` ile açılır
  (klasör silinebilsin diye). Cubby açıksa kapatılmasını bekler. `uninstall.exe /S _?=<klasör>`'ü
  gizli çalıştırıp bekler, sonra kalan `uninstall.exe`'yi ve boş klasörü siler. Kapanınca geçici
  kopya kendini siler.
- "Dünyalarımı ve ayarlarımı da sil" işaretliyse yalnız iki klasör silinir:
  `%APPDATA%\com.quacomes.cubby` ve `%LOCALAPPDATA%\com.quacomes.cubby`.
- Tauri'nin kurulumu eski sürümü kaldırırken `UninstallString`'i NSIS argümanlarıyla (`/UPDATE`,
  `/P`, `/S`, `_?=`) çağırır. `CubbyUninstall.exe` bunları görünce pencere açmaz; argümanları olduğu
  gibi `uninstall.exe`'ye verir, bekler ve çıkış kodunu döndürür.
- CI'da (`src-tauri` denetimleri) dosya yerine boş bir yer tutucu konur; Tauri yalnız var olmasını ister.
- Yerel deneme (yalnız hata ayıklama derlemesi): `cargo build --example fake_uninstall` hiçbir şey
  kaldırmayan sahte bir `uninstall.exe` verir (`FAKE_LOG`, `FAKE_CODE`); `CUBBY_FAKE_APPDATA` ve
  `CUBBY_FAKE_LOCALAPPDATA` veri silmeyi sahte klasörlere yönlendirir.
  `CubbyUninstall.exe --render-screens <klasör>` ekranları PNG'ye yazar.

## Kanallar

- **Kararlı:** pre-release olmayan en yeni sürüm.
- **Deneme:** en yenisi, pre-release'ler dahil. Ayarlar › Güncellemeler › "Deneme sürümlerini al".
  Bir deneme sürümü kurulu olan (ör. `0.2.0-beta.1`) kendiliğinden deneme kanalındadır.
- Deneme kanalındaki biri, kararlı `0.2.0` çıkınca ona geçer; sonra yine ayarına göre devam eder.

## İlk kurulum (ör. test eden biri)

1. GitHub Releases'tan `Cubby_<sürüm>_x64-setup.exe` indirilir ve kurulur. Yönetici izni gerekmez,
   kullanıcı başına kurulur.
2. Kod imzası olmadığı için Windows SmartScreen "Bilinmeyen yayıncı" diyebilir:
   **Ek bilgi › Yine de çalıştır**. Uygulamanın içinden inen güncellemelerde bu uyarı çıkmaz.
3. Sonraki sürümler kendiliğinden gelir.

## Kullanıcı ne görür

- Güncelleme arkada iner (Ayarlar'dan kapatılabilir).
- Hazır olunca kenar çubuğunda "Güncelleme hazır" satırı çıkar. Tıklayınca "Neler yeni", açık dünya
  uyarısı ve **Yeniden başlat** / Sonra seçenekleri gelir.
- Asla kendiliğinden yeniden başlamaz. "Sonra" denirse Cubby tamamen kapatılınca sessizce kurulur.
- Yeni sürümle ilk açılışta bir kez "Cubby x.y sürümüne güncellendi · Neler yeni" bildirimi çıkar.
- Geliştirme derlemesi (`bun run tauri dev`) hiç güncellenmez.

## Hata raporları

İzin veren oyuncuların çökmeleri ve hataları `/api/report`'a gelir (`src-tauri/src/reports.rs`,
`web/lib/errors.ts`). Aynı hatalar tek grupta toplanır; yeni bir çökme türünde e-posta gider.

- `cubby.quacomes.com/errors`: yalnız "Kurucu" rozetli hesapla girilince açılır, başkasına 404 döner.
- "Çözüldü" denilen hata daha yeni bir sürümde görülürse kendiliğinden açılır ve yeniden haber verir.
- Oyuncu Ayarlar › Hakkında'daki rapor kodunu yazarsa sayfada onunla süzülür.
- Raporlar 90 gün sonra silinir; oyuncu izni kapatınca kendi raporları hemen silinir.
- Geliştirme derlemesi rapor göndermez. Denemek için: `CUBBY_REPORTS=http://localhost:<port>`.

## Veritabanı yedeği

Neon veritabanının yedeği her gece 00:00 UTC'de (TR 03:00), ikinci hesabın gizli reposunda
alınır: **`firatmio-bakcup/cubby-backups`**. Ana hesabın (`firatmio`) GitHub Actions'ı kısıtlı
olduğu için workflow bu repoda durmaz. Elle çalıştırmak için: o repo › Actions › DB backup ›
**Run workflow**.

1. `pg_dump --format=custom --no-owner` salt okunur `cubby_backup` rolüyle döker. İstemci sürümü
   Neon'unkiyle aynı olmalı (workflow'da `PG`).
2. Döküm `age` ile açık anahtara şifrelenir. Ham döküm yalnız runner'ın geçici diskinde durur, iş
   sonunda silinir.
3. `cubby-YYYY-MM-DD.dump.age` aynı reponun **`backups`** dalına gider; workflow `main`'de kalır.
   Son 30 dosya tutulur. Her seferinde tek commit'lik yetim dal zorla push edilir, geçmiş birikmez.
   Push reponun kendi `github.token`'ıyla yapılır; ayrı bir token gerekmez.

### Kurulum (bir kere)

| Ne | Nerede |
| --- | --- |
| Workflow | `firatmio-bakcup/cubby-backups` › `main` › `.github/workflows/backup.yml` |
| age gizli anahtarı | `%USERPROFILE%\.cubby\backup.key` (**hiçbir repoya girmez**) |
| age açık anahtarı | `backup.yml` › `env.AGE_PUBLIC_KEY` (gizli değil; 2026-12-12'de üretildi) |
| `NEON_BACKUP_URL` | `firatmio-bakcup/cubby-backups` › Settings › Secrets and variables › Actions |

1. age: `winget install FiloSottile.age`, sonra
   `age-keygen -o "$env:USERPROFILE\.cubby\backup.key"`. Ekrana yazan `Public key: age1…` satırı açık
   anahtardır; workflow'a yazılır. **`backup.key`'i bir parola yöneticisine yedekle.** Kaybolursa
   hiçbir yedek açılamaz. Anahtar kuantum sonrası (ML-KEM-768 + X25519) olduğu için şifrelemede de
   çözmede de **age 1.4+** gerekir.
2. Neon'da salt okunur rol: Neon konsolu › SQL Editor'de (parolayı kendin seç):

   ```sql
   CREATE ROLE cubby_backup LOGIN PASSWORD '…';
   GRANT pg_read_all_data TO cubby_backup;
   ```

3. `NEON_BACKUP_URL`: Neon › Connect › bu rol, **pooler'sız** bağlantı (adresinde `-pooler` olmayan),
   `?sslmode=require` ile. Değeri kendin gir (komut satırına değil, soruya yapıştırılır):
   `gh secret set NEON_BACKUP_URL --repo firatmio-bakcup/cubby-backups`.

GitHub, 60 gün hiç commit görmeyen repolarda zamanlanmış işleri durdurur; yedek her gece commit
attığı için bu olmaz, olursa Actions'tan yeniden açılır.

### Geri yükleme

```bash
gh api "repos/firatmio-bakcup/cubby-backups/contents/cubby-2026-12-15.dump.age?ref=backups" \
  -H "Accept: application/vnd.github.raw" > x.dump.age
age -d -i backup.key x.dump.age | pg_restore --no-owner --no-privileges -d <hedef>
```

- `gh` o an `firatmio-bakcup` hesabında olmalı (`gh auth switch`), ya da komuta
  `GH_TOKEN=$(gh auth token --user firatmio-bakcup)` ver.
- `<hedef>` boş bir veritabanı olmalı. Önce bir denemede (Docker, Neon'da bir dal) aç, sonra gerçeğe
  geç.
- `--no-privileges`: dökümdeki `GRANT`'ler hedefte olmayan rollere gider; atlanmazsa `pg_restore`
  hata sayar.

Docker'da deneme (2026-12-15'te yapıldı: 15 tablo, hatasız):

```bash
docker run -d --rm --name cubby-restore -e POSTGRES_PASSWORD=deneme postgres:18
age -d -i "$USERPROFILE/.cubby/backup.key" x.dump.age \
  | docker exec -i cubby-restore pg_restore -U postgres --no-owner --no-privileges -d postgres
docker exec cubby-restore psql -U postgres -c "\dt"
docker stop cubby-restore
```

## Discord botu

Komutlar (`/indir`, `/sürüm`, `/yardım`, `/dünya`) sitede çalışır: `web/lib/discord.ts` istekleri karşılar,
metinler ve kartlar `web/lib/discord-ui.ts`'tedir. Metin değişikliği site yayınıyla gelir. Komutun adı,
açıklaması ya da seçeneği değişirse yayından sonra bir kez kaydedilir:

```powershell
bun scripts/discord-commands.ts
```

Bot anahtarı gizlidir (`%USERPROFILE%\.cubby\discord-bot-token`); siteye konmaz. `/dünya`'nın çalıştığı kanallar
ve yardım kanalı `discord-ui.ts`'te kimlikleriyle yazılıdır; kanal silinip yeniden açılırsa güncellenir.

### Hesap bağlama

`/discord` sayfası Cubby hesabını Discord hesabıyla eşler (`web/lib/discord-account.ts`, `logins.shared_at`). Siteye
Discord ile girmiş olmak yetmez; bot yalnız bu sayfada bağlananı tanır. Bağlanan kişi sunucudaki "Cubby oyuncusu"
rolünü Bağlantılı Roller'den alır.

- Developer Portal › Cubby: yönlendirme adresi `https://cubby.quacomes.com/auth/callback`, Linked Roles Verification
  URL `https://cubby.quacomes.com/discord`.
- Vercel: `DISCORD_BOT_CLIENT_SECRET` (gizli). Yoksa sayfa "Bağlama şu an kapalı" der, gerisi çalışır.
- Rol koşulu komutlarla birlikte kaydedilir (`bun scripts/discord-commands.ts`).
- `/profil`, `/dünyalarım`, `/görev`, `/kredi` yalnız role görünür: Sunucu Ayarları › Entegrasyonlar › Cubby.
- `#welcome` kartı: `bun scripts/discord-link-card.ts`; metni değişince sonuna mesajın bağlantısı eklenir, kart
  yerinde güncellenir (webhook adresi `%USERPROFILE%\.cubby\discord-welcome-webhook`, gizli).

## YouTube duyurusu

Cubby App kanalında bir video herkese açılınca site `#announcements`'a Cubby adıyla yazar (`web/lib/youtube.ts`).
YouTube `/api/youtube`'a haber verir; site videoyu YouTube'un akışında görmeden duyurmaz, aynı videoyu ikinci kez
yazmaz. Liste dışı videolar duyurulmaz. Günlük iş (`vercel.json` › `schedules`) aboneliği yeniler ve kaçanı duyurur.

- Vercel (Production): `DISCORD_NEWS_WEBHOOK` (`#announcements` webhook'u, gizli) ve `CRON_SECRET` (rastgele, gizli).
  İkisinden biri yoksa duyuru yapılmaz.
- İlk yayından sonra abonelik için günlük iş bir kez elle çalıştırılır: Vercel › Observability › Schedules › Run Schedule.
