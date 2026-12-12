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
bun run release 0.2.0-beta.2 --beta
```

- `--beta` → GitHub'da **pre-release**; yalnız deneme kanalındakiler alır.
- Kararlı sürüm için `--beta` olmadan: `bun run release 0.2.0`.
- `--notes "- Şu düzeldi"` verilmezse "Neler yeni" metni önceki etiketten bu yana commit başlıklarından
  oluşur (`docs:`/`chore:` olanlar hariç).
- `--dry`: yalnız derler; commit, push ve yükleme yapmaz.

Komut sırasıyla:
1. Çalışma alanının temiz olduğuna, sürümün yeni olduğuna ve `main`'de olduğuna bakar.
2. Sürümü üç dosyaya yazar.
3. Derler ve imzalar. Microsoft girişi kapalıdır (plan A).
4. `chore: <sürüm> sürümü` commit'ini atar, `v<sürüm>` etiketini koyar ve push eder.
5. Kurulum dosyasını ve imzasını GitHub Releases'a yükler.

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
- Hazır olunca başlık çubuğunda "Güncelleme hazır" hapı çıkar. Tıklayınca "Neler yeni", açık dünya
  uyarısı ve **Yeniden başlat** / Sonra seçenekleri gelir.
- Asla kendiliğinden yeniden başlamaz. "Sonra" denirse Cubby tamamen kapatılınca sessizce kurulur.
- Yeni sürümle ilk açılışta bir kez "Cubby x.y sürümüne güncellendi · Neler yeni" bildirimi çıkar.
- Geliştirme derlemesi (`bun run tauri dev`) hiç güncellenmez.
