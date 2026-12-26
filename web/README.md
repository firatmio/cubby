# Cubby sitesi ve sunucusu (`web/`)

`cubby.quacomes.com`: tanıtım sitesi, kısa davet kodları (`K7M-2QX`) ve davet sayfası
(`/join/<KOD>`), Cubby hesapları (profil, arkadaşlar, kupalar, CC ve kozmetikler) ve bunların API'si.
Vercel Functions (çatısız, TypeScript), Upstash Redis (davetler ve kısa süreli veriler) ve Neon
Postgres (hesaplar). Uygulama adresi `src-tauri/src/consts.rs` → `JOIN_WEB`.

## Uçlar

| Yöntem | Yol | Ne yapar |
| --- | --- | --- |
| `POST` | `/api/invites` `{invite}` | Uzun davet için kısa kod: `{code, owner, url}` (IP başına 20/saat) |
| `GET` | `/api/invites/:code` | `{invite}` ya da 404 (IP başına 30/dk, 300/gün; sayfayla ortak) |
| `PUT` | `/api/invites/:code` `{owner, invite}` | İçeriği ve 60 günlük süreyi tazeler |
| `DELETE` | `/api/invites/:code` `{owner}` | "Daveti yenile"de eski kodu siler |
| `GET` | `/join/:code`, `/join?code=` | Davet sayfası (OG etiketli, Türkçe/İngilizce, `noindex`) |
| `GET` | `/` | Tanıtım sitesi (Türkçe/İngilizce) |
| `GET` | `/tr`, `/tr/download` … | Aynı sayfaların Türkçesi, sabit adreste (Google için) |
| `GET` | `/rehber/:ad`, `/guide/:ad` | Rehberler (`lib/guides.ts`); yeni rehber site haritasına kendiliğinden girer |
| `GET` | `/sitemap.xml` | Site haritası (`public/robots.txt` gösterir) |
| `GET` | başka her şey | 404 sayfası |

`owner` yalnız host'ta durur; sunucuda SHA-256'sı tutulur. Kodlar 31 karakterli alfabeden
(0/O, 1/I/L yok) 6 karakter. Kayıt 60 gün dokunulmazsa silinir; uygulama dünya açılınca ve davet
paneli açılınca tazeler.

## Geliştirme

```bash
cd web
bun install
bun test
bunx tsc --noEmit
```

## Veritabanı

Hesaplar Postgres'te; şema `db/NNN_*.sql` göçleriyle kurulur ve her göç tek işlemde, bir kez çalışır.
Yeni bir göç **yayından önce** uygulanır, yoksa yeni kod eksik tabloya çarpar:

```bash
cd web
DATABASE_URL=… bun scripts/migrate.ts
```

`DATABASE_URL` yalnız Vercel'in ortam değişkenlerinde durur, repoya girmez. Testler gerçek veritabanı
yerine bellekte çalışan PGlite kullanır.

## Yayın

Proje `cubby-join` (Vercel, kök `web`), bölge `fra1`. Redis: Vercel Marketplace › Upstash for Redis
(ücretsiz plan); `KV_REST_API_URL` / `KV_REST_API_TOKEN` kendiliğinden gelir.

```bash
cd web
vercel deploy --prod
```

Alan adı `cubby.quacomes.com` Cloudflare'de **DNS only** (gri bulut) olmalı: proxy açıkken Vercel
istemci IP'si yerine Cloudflare'in IP'sini görür ve IP başına sınırlar herkesi aynı kovaya atar.

## Web girişi: Discord, Google ve e-posta

Anahtarlar repoya girmez; hepsi Vercel'in ortam değişkenlerinde durur:

```powershell
vercel env add DISCORD_CLIENT_ID --cwd web
vercel env pull web/.env.local --cwd web   # yerelde denemek için
```

**Yönlendirme adresi (Redirect URI)** iki sağlayıcıda da aynı:

| Ortam | Adres |
|---|---|
| Üretim | `https://cubby.quacomes.com/auth/callback` |
| Yerel (`vercel dev --listen 3007`) | `http://localhost:3007/auth/callback` |

**Discord** (discord.com/developers › uygulama › OAuth2)
- Redirects: iki adresi de ekle. Kapsam yalnız `identify`, e-posta istenmez.
- `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`

**Google** (console.cloud.google.com › APIs & Services)
- OAuth consent screen: ad Cubby, yetkili alan adı `quacomes.com`, kapsamlar `openid` ve `email`.
  Test bitince "In production"a al; yoksa yalnız test kullanıcıları girebilir.
- Credentials › Create OAuth client ID › "Web application" › Authorized redirect URIs: iki adres.
  JavaScript origins gerekmez.
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`

**E-posta kodu** kendi posta sunucumuzdan SMTP ile gider (alan adının SPF/DMARC kuralı Vercel'in
doğrudan göndermesine izin vermez): `SMTP_HOST`, `SMTP_PORT` (465 ya da 587), `SMTP_USER`,
`SMTP_PASS`, `MAIL_FROM` ya da `SMTP_FROM` (`Cubby <no-reply@quacomes.com>`). SMTP yoksa yerelde kod konsola yazılır,
üretimde e-postayla giriş kapalı görünür. Anahtarı olmayan sağlayıcının düğmesi görünmez.

**Sayfalar:** `/login`, `/login/again`, `/login/app`, `/signup`, `/account`, `/link/KOD`,
`/auth/discord`, `/auth/google`, `/auth/callback`. Hepsi `api/account.ts`'e gider (Hobby planı 12
fonksiyon). Rewrite hedefinde sorgu varsa gelen sorgu düşer; bu yüzden sayfalar sorgu değil yol ve
çerez kullanır.
