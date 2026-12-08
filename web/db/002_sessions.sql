-- Web oturumları: çerezdeki rastgele belirtecin SHA-256 özeti tutulur, belirtecin kendisi değil.

create table sessions (
  id text primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  -- Cihaz kaldırma, giriş yöntemi kaldırma ve hesap silme bu zamana kadar yeniden giriş istemez.
  fresh_until timestamptz not null,
  -- Tarayıcının kısa adı ("Chrome · Windows"), oturum listesinde gösterilir.
  agent text not null default ''
);
create index sessions_account on sessions(account_id);

-- Discord/Google'da gösterilecek ad (subject sağlayıcının kimlik numarası).
alter table logins add column label text;
