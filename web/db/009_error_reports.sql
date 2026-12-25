-- Hata raporları: oyuncu izin verdiyse uygulamanın gönderdiği çökme ve hatalar. Kişiye bağlanmaz;
-- `install` uygulamanın ürettiği rastgele numaradır (hesap ve cihaz anahtarıyla ilgisi yok).
create table error_groups (
  id bigserial primary key,
  -- Aynı hatanın raporları tek grupta (lib/errors.ts → fingerprint).
  fingerprint text not null unique,
  kind text not null check (kind in ('panic', 'exit', 'ui', 'game', 'server', 'background', 'command')),
  place text not null,
  title text not null,
  count integer not null default 0,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  first_version text not null,
  last_version text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  -- Çözüldü denildiğindeki son sürüm; daha yenisinde görülürse grup yeniden açılır.
  resolved_version text,
  mailed_at timestamptz
);
create index error_groups_list on error_groups (status, last_seen desc);

create table error_reports (
  -- Uygulamanın verdiği numara: yanıtı kaybolan gönderim tekrar edilince ikinci kez sayılmaz.
  id uuid primary key,
  group_id bigint not null references error_groups (id) on delete cascade,
  install uuid not null,
  version text not null,
  count integer not null,
  message text not null,
  trace text not null,
  context jsonb not null default '{}',
  happened_at timestamptz not null,
  at timestamptz not null default now()
);
create index error_reports_group on error_reports (group_id, at desc);
create index error_reports_install on error_reports (install);
create index error_reports_at on error_reports (at);
