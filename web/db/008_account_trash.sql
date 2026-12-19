-- Silinen hesaplar: kim, ne zaman, nereden sildi (kalıcı kayıt) ve 30 gün geri getirilebilsin diye
-- hesabın bütün satırlarının kopyası. Süre bitince kopya, ad ve görünen ad boşaltılır (purged_at);
-- hesap kimliği, zaman ve yol kalır.
create table account_trash (
  id bigserial primary key,
  account_id uuid not null,
  handle text not null,
  display_name text not null,
  -- app (uygulamadan sil), web (sitede sil), merge (iki hesap birleşirken düşen).
  via text not null check (via in ('app', 'web', 'merge')),
  -- Silen cihazın anahtarı (uygulamadan silindiyse).
  device text,
  deleted_at timestamptz not null default now(),
  -- Tablo adı → satırlar (to_jsonb); geri getirmede aynen yazılır.
  data jsonb,
  -- Girişle eşleştirme: [{"kind": "google", "subject": "…"}].
  logins jsonb,
  device_keys text[] not null default '{}',
  restored_at timestamptz,
  purged_at timestamptz
);
create index account_trash_account on account_trash (account_id);
create index account_trash_handle on account_trash (handle) where data is not null;
create index account_trash_logins on account_trash using gin (logins jsonb_path_ops) where data is not null;
create index account_trash_devices on account_trash using gin (device_keys) where data is not null;
