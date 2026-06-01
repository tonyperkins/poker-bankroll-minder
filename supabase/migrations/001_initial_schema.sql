-- ============================================================
-- Poker Bankroll Minder — Initial Schema
-- ============================================================

-- Enable UUID generation
create extension if not exists "pgcrypto";

-- ============================================================
-- Enums
-- ============================================================

create type currency_code as enum ('USD', 'EUR', 'GBP');

create type game_family as enum (
  'holdem', 'omaha', 'stud', 'draw', 'mixed'
);

create type betting_structure as enum (
  'no_limit', 'pot_limit', 'fixed_limit', 'spread_limit', 'cap_limit'
);

create type expense_type as enum (
  'food_drink', 'tips', 'transportation', 'other'
);

create type financial_transaction_type as enum (
  'membership', 'time_purchase'
);

create type tournament_entry_type as enum (
  'initial', 'reentry', 'rebuy', 'addon'
);

-- ============================================================
-- Venue Groups
-- ============================================================

create table venue_groups (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  name          text not null,
  notes         text,
  is_archived   boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table venue_groups enable row level security;

create policy "Users manage own venue groups"
  on venue_groups for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================
-- Venues
-- ============================================================

create table venues (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null references auth.users(id) on delete cascade,
  venue_group_id      uuid references venue_groups(id) on delete set null,
  name                text not null,
  address             text,
  phone               text,
  currency            currency_code not null default 'USD',
  current_hourly_rate numeric(10,2),
  notes               text,
  is_archived         boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

alter table venues enable row level security;

create policy "Users manage own venues"
  on venues for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================
-- Game Configs
-- ============================================================

create table game_configs (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  name              text,
  game_family       game_family not null,
  betting_structure betting_structure not null,
  stakes            numeric(10,2)[] not null,
  is_archived       boolean not null default false,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

alter table game_configs enable row level security;

create policy "Users manage own game configs"
  on game_configs for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================
-- Sessions (base fields shared by cash + tournament)
-- ============================================================

create table sessions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  session_type    text not null check (session_type in ('cash', 'tournament')),
  venue_id        uuid not null references venues(id) on delete restrict,
  game_config_id  uuid not null references game_configs(id) on delete restrict,
  started_at      timestamptz not null,
  ended_at        timestamptz,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table sessions enable row level security;

create policy "Users manage own sessions"
  on sessions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================
-- Session Expenses
-- ============================================================

create table session_expenses (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references sessions(id) on delete cascade,
  type        expense_type not null,
  amount      numeric(10,2) not null,
  notes       text
);

alter table session_expenses enable row level security;

create policy "Users manage own session expenses"
  on session_expenses for all
  using (
    exists (
      select 1 from sessions s
      where s.id = session_expenses.session_id
        and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from sessions s
      where s.id = session_expenses.session_id
        and s.user_id = auth.uid()
    )
  );

-- ============================================================
-- Cash Session Details
-- ============================================================

create table cash_session_details (
  session_id  uuid primary key references sessions(id) on delete cascade,
  cash_out    numeric(10,2)
);

alter table cash_session_details enable row level security;

create policy "Users manage own cash session details"
  on cash_session_details for all
  using (
    exists (
      select 1 from sessions s
      where s.id = cash_session_details.session_id
        and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from sessions s
      where s.id = cash_session_details.session_id
        and s.user_id = auth.uid()
    )
  );

-- ============================================================
-- Buy-ins (cash sessions)
-- ============================================================

create table buy_ins (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references sessions(id) on delete cascade,
  amount      numeric(10,2) not null,
  occurred_at timestamptz not null
);

alter table buy_ins enable row level security;

create policy "Users manage own buy ins"
  on buy_ins for all
  using (
    exists (
      select 1 from sessions s
      where s.id = buy_ins.session_id
        and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from sessions s
      where s.id = buy_ins.session_id
        and s.user_id = auth.uid()
    )
  );

-- ============================================================
-- Tournament Session Details
-- ============================================================

create table tournament_session_details (
  session_id        uuid primary key references sessions(id) on delete cascade,
  tournament_name   text,
  payout_amount     numeric(10,2),
  payout_place      integer
);

alter table tournament_session_details enable row level security;

create policy "Users manage own tournament session details"
  on tournament_session_details for all
  using (
    exists (
      select 1 from sessions s
      where s.id = tournament_session_details.session_id
        and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from sessions s
      where s.id = tournament_session_details.session_id
        and s.user_id = auth.uid()
    )
  );

-- ============================================================
-- Tournament Entries
-- ============================================================

create table tournament_entries (
  id          uuid primary key default gen_random_uuid(),
  session_id  uuid not null references sessions(id) on delete cascade,
  type        tournament_entry_type not null,
  amount      numeric(10,2) not null,
  occurred_at timestamptz
);

alter table tournament_entries enable row level security;

create policy "Users manage own tournament entries"
  on tournament_entries for all
  using (
    exists (
      select 1 from sessions s
      where s.id = tournament_entries.session_id
        and s.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from sessions s
      where s.id = tournament_entries.session_id
        and s.user_id = auth.uid()
    )
  );

-- ============================================================
-- Financial Transactions
-- ============================================================

create table financial_transactions (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  type            financial_transaction_type not null,
  venue_id        uuid references venues(id) on delete set null,
  venue_group_id  uuid references venue_groups(id) on delete set null,
  occurred_at     timestamptz not null,
  notes           text,
  -- shared: actual cash paid (used by both time_purchase and membership)
  amount          numeric(10,2) not null,
  -- membership-only fields
  period_start    date,
  period_end      date,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table financial_transactions enable row level security;

create policy "Users manage own financial transactions"
  on financial_transactions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- ============================================================
-- updated_at triggers
-- ============================================================

create or replace function set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger set_updated_at before update on venue_groups
  for each row execute function set_updated_at();

create trigger set_updated_at before update on venues
  for each row execute function set_updated_at();

create trigger set_updated_at before update on game_configs
  for each row execute function set_updated_at();

create trigger set_updated_at before update on sessions
  for each row execute function set_updated_at();

create trigger set_updated_at before update on financial_transactions
  for each row execute function set_updated_at();

-- ============================================================
-- Useful indexes
-- ============================================================

create index on sessions (user_id, started_at desc);
create index on sessions (venue_id);
create index on sessions (game_config_id);
create index on buy_ins (session_id);
create index on tournament_entries (session_id);
create index on session_expenses (session_id);
create index on financial_transactions (user_id, occurred_at desc);
create index on venues (user_id);
create index on venue_groups (user_id);
create index on game_configs (user_id);
