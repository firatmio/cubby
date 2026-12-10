-- Cubby Kredisi (CC) ve kozmetikler.

-- Defter: her kazanç ve harcama bir satır; bakiye toplamdır. (reason, ref) tekil olduğu için aynı
-- ödül iki kez yazılamaz, aynı eşya iki kez alınamaz. reason: tier (miner:3), special (founder),
-- play (gün; günün toplamı güncellenir), quest (2026-W50:partners3, 2026-12-10:daily), buy (eşya).
create table credit_ledger (
  id bigserial primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  amount integer not null,
  reason text not null,
  ref text not null,
  created_at timestamptz not null default now(),
  unique (account_id, reason, ref)
);
create index credit_ledger_account on credit_ledger (account_id, id);

-- Bakiye: defterin toplamı, tetikleyiciyle güncel tutulur. Alım bu satırı kilitleyip bakiyeyi
-- denetler; eksiye düşemez (iki alım yarışırsa ikincisi beklenir ve yeniden denetlenir).
alter table accounts add column credits integer not null default 0 check (credits >= 0);

create function credit_ledger_balance() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    update accounts set credits = credits + new.amount where id = new.account_id;
  elsif tg_op = 'UPDATE' then
    update accounts set credits = credits + new.amount - old.amount where id = new.account_id;
  end if;
  return null;
end $$;

create trigger credit_ledger_balance after insert or update of amount on credit_ledger
  for each row execute function credit_ledger_balance();

-- Arkadaşla doğrulanmış etkin dakika (gün başına; gün Türkiye saatiyle).
create table play_days (
  account_id uuid not null references accounts(id) on delete cascade,
  day date not null,
  minutes integer not null check (minutes >= 0),
  primary key (account_id, day)
);

-- O gün kiminle oynandı; host: hesap ev sahibiydi (arkadaşı ağırladı).
create table play_partners (
  account_id uuid not null references accounts(id) on delete cascade,
  partner_id uuid not null references accounts(id) on delete cascade,
  day date not null,
  host boolean not null default false,
  primary key (account_id, partner_id, day),
  check (account_id <> partner_id)
);

-- Giyilen kozmetikler: {"frame": "frame.gold", "color": "color.aqua", "title": "title.miner"}.
alter table accounts add column equipped jsonb not null default '{}'::jsonb;
