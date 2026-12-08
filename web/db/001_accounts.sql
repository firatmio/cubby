-- Cubby hesabı: profil, cihazlar, web giriş yöntemleri.

create table accounts (
  id uuid primary key default gen_random_uuid(),
  -- Benzersiz ad (`@ad`), küçük harf.
  handle text not null unique,
  display_name text not null,
  -- `preset:<n>` ya da `skin` (avatars tablosunda).
  avatar text not null default 'preset:0',
  -- Avatar her değiştiğinde artar (önbellek kırıcı).
  avatar_version integer not null default 0,
  profile_public boolean not null default false,
  created_at timestamptz not null default now()
);

create table avatars (
  account_id uuid primary key references accounts(id) on delete cascade,
  -- 64×64 ya da 64×32 skin PNG, base64.
  png text not null,
  -- `upload` ya da `mojang`.
  source text not null
);

-- Hesaba bağlı cihazlar: iroh açık anahtarı (Ed25519, hex). Bir cihaz tek hesaba bağlıdır.
create table devices (
  key text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  label text not null,
  added_at timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index devices_account on devices(account_id);

-- Web giriş yöntemleri (e-posta, parola, Discord, Google): Aşama 2'de dolar.
create table logins (
  id bigserial primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  kind text not null check (kind in ('email', 'password', 'discord', 'google')),
  -- E-posta adresi (küçük harf) ya da sağlayıcının kullanıcı kimliği.
  subject text not null,
  -- Parola özeti (scrypt); diğerlerinde boş.
  secret text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  unique (kind, subject)
);
create index logins_account on logins(account_id);

-- Bırakılan adlar: bir süre eski sahibine yönlendirilir, başkası alamaz.
create table handle_history (
  handle text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  until timestamptz not null
);
