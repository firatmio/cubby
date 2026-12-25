-- Discord sunucusundaki bot bu hesabı kullanabilir mi: yalnız `/discord` sayfasında "Bağla" denince dolar.
-- Discord ile giriş yapmış olmak yetmez (o izin yalnız giriş içindi).
alter table logins add column shared_at timestamptz;
