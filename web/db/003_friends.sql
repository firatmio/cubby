-- Arkadaşlar: karşılıklı arkadaşlıklar ve bekleyen istekler.

-- Her çift tek satır: küçük kimlik `a`'da (aynı arkadaşlık iki kez yazılamaz).
create table friendships (
  a uuid not null references accounts(id) on delete cascade,
  b uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (a, b),
  check (a < b)
);
create index friendships_b on friendships(b);

create table friend_requests (
  from_id uuid not null references accounts(id) on delete cascade,
  to_id uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (from_id, to_id),
  check (from_id <> to_id)
);
create index friend_requests_to on friend_requests(to_id);
