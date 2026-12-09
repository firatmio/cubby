-- Kupalar ve rozetler: dünya başına ilerleme, ağırlanan arkadaşlar, özel rozetler ve vitrin.

-- Kupa değeri dünya başına tutulur (Minecraft istatistikleri dünyada birikir); kupanın değeri
-- dünyaların toplamı. `world` raporlayan cihazın anahtarı ve dünyanın kimliği. Değer yalnız artar.
create table emblem_progress (
  account_id uuid not null references accounts(id) on delete cascade,
  trophy text not null,
  world text not null,
  value bigint not null check (value >= 0),
  updated_at timestamptz not null default now(),
  primary key (account_id, trophy, world)
);

-- "Ev sahibi": dünyasına davetle gelen farklı arkadaşlar (her çift bir kez).
create table emblem_hosted (
  host_id uuid not null references accounts(id) on delete cascade,
  guest_id uuid not null references accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (host_id, guest_id),
  check (host_id <> guest_id)
);

-- Elle verilen özel rozetler (geliştirici, test ekibi, etkinlik). "İlk 100" kayıt sırasından hesaplanır.
create table emblem_specials (
  account_id uuid not null references accounts(id) on delete cascade,
  special text not null,
  granted_at timestamptz not null default now(),
  primary key (account_id, special)
);

-- Profilde sergilenen amblemler, sırayla.
alter table accounts add column emblem_shelf text[] not null default '{}';
