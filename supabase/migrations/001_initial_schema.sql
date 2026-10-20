-- ============================================================
-- Poker Bankroll Minder — Initial Schema (spec §6)
--
-- Design notes:
--  * Client-generated UUIDv4 PKs (no DB-side default) → every write is an
--    idempotent upsert(onConflict:id).
--  * `session` is a single table; cash/tournament discriminated by `kind`.
--    buy_ins / entries / expenses / payout are JSONB on the row — a session is
--    one atomic syncable unit (spec §4.4).
--  * Reference data (venue_group, venue, game_config, financial_transaction)
--    stays relational with FKs.
--  * Soft deletes via `deleted_at` everywhere; rows are never hard-deleted in
--    normal operation.
--  * RLS on every table: a user only ever sees/writes their own rows.
--  * Money is stored as integer minor units (cents) in `bigint` columns and in
--    the JSONB amount fields — never float-accumulates (spec §12). Exception:
--    `stakes` (JSONB number[]) stays in dollars; it's config shown directly and
--    never summed.
-- ============================================================

-- ============================================================
-- Venue Group
-- ============================================================

create table venue_group (
  id          uuid primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  name        text not null,
  notes       text,
  is_archived boolean not null default false,
  created_at  timestamptz not null,
  updated_at  timestamptz not null,
  deleted_at  timestamptz
);

-- ============================================================
-- Venue
-- ============================================================

create table venue (
  id                  uuid primary key,
  user_id             uuid not null references auth.users(id) on delete cascade,
  venue_group_id      uuid references venue_group(id) on delete set null,
  name                text not null,
  address             text,
  phone               text,
  currency            text not null default 'USD',
  current_hourly_rate bigint,                  -- cents
  notes               text,
  is_archived         boolean not null default false,
  created_at          timestamptz not null,
  updated_at          timestamptz not null,
  deleted_at          timestamptz
);

-- ============================================================
-- Game Config
-- ============================================================

create table game_config (
  id                uuid primary key,
  user_id           uuid not null references auth.users(id) on delete cascade,
  name              text,
  game_family       text not null,
  betting_structure text not null,
  stakes            jsonb not null,          -- number[]
  is_archived       boolean not null default false,
  created_at        timestamptz not null,
  updated_at        timestamptz not null,
  deleted_at        timestamptz
);

-- ============================================================
-- Financial Transaction
-- ============================================================

create table financial_transaction (
  id             uuid primary key,
  user_id        uuid not null references auth.users(id) on delete cascade,
  type           text not null,             -- membership | time_purchase
  amount         bigint not null,           -- cents
  venue_id       uuid references venue(id) on delete set null,
  venue_group_id uuid references venue_group(id) on delete set null,
  occurred_at    timestamptz not null,
  period_start   timestamptz,
  period_end     timestamptz,
  notes          text,
  created_at     timestamptz not null,
  updated_at     timestamptz not null,
  deleted_at     timestamptz
);

-- ============================================================
-- Session (single table; embedded collections as JSONB)
-- ============================================================

create table session (
  id              uuid primary key,
  user_id         uuid not null references auth.users(id) on delete cascade,
  kind            text not null check (kind in ('cash', 'tournament')),
  venue_id        uuid not null references venue(id) on delete restrict,
  game_config_id  uuid not null references game_config(id) on delete restrict,
  started_at      timestamptz not null,
  ended_at        timestamptz,
  expenses        jsonb not null default '[]',   -- SessionExpense[]
  notes           text,
  -- cash:
  buy_ins         jsonb,                    -- BuyIn[] (amounts in cents)
  cash_out        bigint,                   -- cents
  -- tournament:
  tournament_name text,
  entries         jsonb,                    -- TournamentEntry[]
  payout          jsonb,                    -- TournamentPayout
  created_at      timestamptz not null,
  updated_at      timestamptz not null,
  deleted_at      timestamptz
);

-- ============================================================
-- Row-Level Security (per-operation; spec §6.2)
-- ============================================================

alter table venue_group           enable row level security;
alter table venue                 enable row level security;
alter table game_config           enable row level security;
alter table financial_transaction enable row level security;
alter table session               enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['venue_group','venue','game_config','financial_transaction','session']
  loop
    execute format($f$
      create policy "own rows - select" on %1$I
        for select using (auth.uid() = user_id);
      create policy "own rows - insert" on %1$I
        for insert with check (auth.uid() = user_id);
      create policy "own rows - update" on %1$I
        for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
      create policy "own rows - delete" on %1$I
        for delete using (auth.uid() = user_id);
    $f$, t);
  end loop;
end $$;

-- ============================================================
-- Data API grants (Supabase no longer auto-grants on new public tables)
-- ============================================================

grant select, insert, update, delete
  on venue_group, venue, game_config, financial_transaction, session
  to authenticated, service_role;

-- ============================================================
-- Indexes
-- ============================================================

create index on session (user_id, started_at desc);
create index on session (user_id, venue_id);
create index on session (user_id, game_config_id);
create index on session (user_id, updated_at);   -- incremental pull
create index on financial_transaction (user_id, occurred_at desc);
create index on venue (user_id);
create index on venue_group (user_id);
create index on game_config (user_id);
