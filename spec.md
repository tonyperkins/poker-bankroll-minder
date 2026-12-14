# Poker Bankroll Minder — Specification

> **Status:** v1 build spec. Data model and stack are settled; this document adds the
> architecture, schema, computed-values, and UX layers needed to build from end-to-end.

---

## 1. Overview

A personal poker bankroll **Minder** focused on:

- Fast and consistent session entry
- Accurate bankroll and profit/loss tracking
- Long-term analytics
- Both cash games and tournaments
- Flexible stake and game configuration
- Lightweight operational expense tracking

**Explicit non-goals.** This app is *not* a poker engine. It does **not**: simulate gameplay,
track hand histories, enforce poker rules, or perform accounting-grade reconciliation.

The single highest-value property of this app is **reliable long-term data consistency**. Every
design decision is subordinate to: *will I actually log every session, accurately, in under
20 seconds, even on garbage casino wifi?*

---

## 2. Core Design Principles

1. **Optimize for consistent data entry.** Minimal friction, fast entry, flexible notes, sensible
   defaults. Avoid over-modeling rare edge cases.
2. **Separate structural / contextual / financial / analytical data.** Game definitions are
   structural; notes are contextual; time purchases are financial transactions; profitability is
   analytical. Don't conflate them.
3. **Derived display values.** Human-readable stake labels are derived from structured data
   (`[1,2,5] → "1/2/5"`). The display string is never the canonical source.
4. **User-scoped from day one.** Every top-level record carries `userId`, enforced at the DB layer
   via row-level security. Single-user today; multi-user later requires only auth/billing changes,
   no data-model changes.
5. **Flexible, not over-engineered.** Supports standard cash, triple-blind, tournaments
   (reentry/rebuy/add-on), hourly rooms, and raked rooms. Does *not* model blind ordering, runtime
   straddle behavior, seat-time reconciliation, or hand-level events.
6. **Offline-first.** The UI never blocks on the network. A session can be created, edited, and
   closed with no connectivity; it syncs when a connection returns. (See §4.)

---

## 3. Supported Poker Formats

**Cash:** e.g. `1/2 NLH`, `1/3 NLH`, `1/2/5 PLO`, `5/10/25 NLH`, `5/5 PLO`.

**Tournaments:** initial entry, reentry, rebuy, add-on, payout, finishing place.

---

## 4. Architecture

### 4.1 Stack (resolved)

| Layer | Choice |
|---|---|
| Framework | React + TypeScript (Vite) |
| UI | shadcn/ui + Tailwind |
| Charts | Recharts |
| PWA | Vite PWA plugin (Workbox) |
| Local store | Dexie.js (IndexedDB) — **source of truth on-device** |
| Remote store | Supabase (Postgres + Auth + RLS) — **durable backup + cross-device sync** |
| Auth | Supabase Auth, magic link (passwordless) |

### 4.2 The offline-first model (read this before touching sync again)

The mental model that makes this tractable: **Dexie is the source of truth the UI reads and
writes. Supabase is a replica.** The UI *never* awaits a network call to render or save. A
background sync engine reconciles Dexie → Supabase → Dexie. This is the inversion that fixes most
"local-first with Supabase" pain — if the UI reads from Supabase and falls back to Dexie, you get
loading spinners, race conditions, and flicker. It shouldn't.

Your case is dramatically simpler than the general local-first problem because:

- **Single writer.** One human, usually one device at a time. True concurrent conflicting edits to
  the same record are near-impossible.
- **Tiny dataset.** A heavy grinder logs maybe 1–2 sessions/day. Lifetime data is megabytes. You
  can hold the entire dataset in memory and sync the whole thing trivially.
- **Mostly append.** Sessions are created and closed once. Edits are rare and almost always to a
  record the same person just created.

Given that, you do **not** need PowerSync, ElectricSQL, or a CRDT layer. Those solve
multi-writer/large-data problems you don't have. (Note them as a future escape hatch only if this
ever becomes a real multi-user product.)

### 4.3 Sync engine design

**Client-generated UUIDs.** Every record's `id` is a UUIDv4 generated on the client at creation
time. This is the single most important decision for painless sync: it makes every write an
**idempotent upsert**. Re-syncing the same record twice is a no-op, not a duplicate.

**Soft deletes.** Records are never hard-deleted client-side. A delete sets `deletedAt`. Deletes
propagate like any other change. (Optionally purge `deletedAt` rows older than N days server-side.)

**Sync metadata on every record:**

```ts
interface SyncMeta {
  updatedAt: string   // ISO. Bumped on every local mutation. Used for last-write-wins.
  deletedAt?: string  // ISO. Soft delete.
  _dirty?: boolean    // local-only: true = has unsynced changes. Never sent to Supabase.
}
```

**Mutation flow (write):**
1. UI mutates a record in Dexie, sets `updatedAt = now`, `_dirty = true`.
2. UI re-renders immediately from Dexie. Done — user sees their change instantly, online or not.
3. `scheduleSync()` debounces changes for 1.5 seconds and starts the same cycle as **Sync now**.
4. Finished session edits remain a draft until Save. Save checks the original version and
   commits one validated session. Cancel, backdrop and close discard the draft. Live tips,
   starts, fee edits and session changes use local transactions.

**Reconciliation flow**
1. On login, reconnect, foregrounding, manual retry, after writes and every five minutes,
   verify the current account and upload only its dirty rows in dependency order.
2. Migration 002 returns the existing row for an older or equal incoming timestamp.
   Apply the acknowledged winner only if the local version still matches the sent version.
3. Fetch each table in ID order with exact counts. Reject incomplete pages, duplicate IDs,
   ownership mismatches and changing counts. An upload missing from the same cycle's
   download goes back into the pending queue.
4. Recheck account identity, then apply all completed downloads in one Dexie transaction.
   Apply newer remote rows to clean records. Remove a missing local row only if it was clean
   before the download, remains clean and has the same version. Preserve pending edits.
5. Only a complete cycle with no pending records advances the last successful sync time.

**Timestamp normalization.** All `updatedAt` comparisons use epoch milliseconds
(`new Date(ts).getTime()`) rather than string comparison. This avoids mismatches between JS ISO
format (`"…Z"`) and PostgreSQL timestamptz format (`"…+00:00"`).

**Sync mutex.** A module-level `_syncing` flag prevents overlapping `syncNow()` calls from the
5-minute interval, the `online` event, and the `scheduleSync()` debounce timer. If a cycle is
already running, further requests for that user coalesce into a follow-up cycle.

**Conflict policy.** Last-write-wins by `updatedAt`, whole-record. Field-level merging is
unnecessary for a single user and adds complexity for no benefit. Document it and move on.

**CSV import idempotency.** `importSessionsCSV()` uses `generateDeterministicUUID(namespace, key)`
to derive stable IDs from the combination of `userId + startedAt + kind` (for sessions),
`userId + venueName` (for venues), etc. Re-importing the same CSV produces the same IDs, so
Dexie's `put()` overwrites rather than duplicating. A pre-insert guard also skips rows whose
deterministic ID already exists in Dexie.

**Push resilience (three layers):**
- **Venue repair** — before each push cycle, scan dirty venues for `venue_group_id` values whose
  parent group no longer exists in local Dexie (from prior hard-deletes) and clear them so the
  venue can sync without violating the FK constraint.
- **`ensureParentsDirty()`** — before each push cycle, walks every dirty child record (sessions,
  venues, transactions) and ensures the parent records they reference via FK (venue, game_config,
  venue_group) are also marked `_dirty = true`. This catches parents that were created locally but
  never had `_dirty` set (e.g. imported records), so they are pushed first in dependency order
  before their children are attempted.
- **FK-ordered push with guard** — entities are pushed in dependency order
  (venue_group → venue → game_config → transaction → session). Within each entity push, a
  per-record guard checks: if a parent FK was *attempted this cycle* (dirty) but did *not*
  successfully land in Supabase, the child record is deferred to the next cycle rather than
  attempted and failing. If the parent was already clean (previously synced), the child is pushed
  normally. If a bulk upsert still fails, the engine retries per-record; on FK violation it calls
  `reMarkParentsDirty()` to re-dirty the referenced parent for the next cycle.

**Sync status visibility (`SyncContext`):**
`SyncProvider` wraps the app and exposes `{ state, error, lastSyncAt, dirtyCount, forceSync }`.
The Account settings tab shows the live sync state (idle / syncing / pending / offline / success / error), last sync
time, a count of unsynced records, any error text, and a **Sync now** button for manual forcing.

### 4.4 Why embed collections as JSONB (the schema decision that eases sync)

`buyIns`, `entries`, and `expenses` are **value objects owned by their session** — always loaded
with the session, never queried independently in any v1 analytic. Store them as **JSONB columns on
the session row**, not as child tables.

This makes a session a **single atomic syncable unit**: one row in, one row out, no multi-table
ordering, no referential-integrity dance during offline replay. It also matches how Dexie wants to
store them (one object per session).

Tradeoff: you can't trivially run "all buy-ins over $500 across all sessions" in SQL. You don't
need that. If you ever do, it's a `jsonb_array_elements` query or a client-side scan over a tiny
dataset. Worth it for the sync simplification.

Reference data (`Venue`, `VenueGroup`, `GameConfig`, `FinancialTransaction`) stays in normal tables
with FKs — they're referenced across sessions and benefit from relational integrity.

### 4.5 Auth (resolved)

Supabase magic link (passwordless). The last valid public configuration and the existing
Supabase session allow local reads and writes while token refresh is pending. Sign-out removes
the persisted session. Missing configuration on first use or a changed project URL shows a
retry screen. Sync requires a matching authenticated session. RLS enforces
per-user isolation. (See §6.3 for the PWA redirect gotcha.)

---

## 5. Data Model (TypeScript)

All top-level records include `userId`, `createdAt`, `updatedAt`, and support `deletedAt`
(soft delete). `id` is a client-generated UUIDv4.

### 5.1 Enums

```ts
type CurrencyCode = "USD" | "EUR" | "GBP"

type GameFamily = "holdem" | "omaha" | "stud" | "draw" | "mixed"

type BettingStructure =
  | "no_limit" | "pot_limit" | "fixed_limit" | "spread_limit" | "cap_limit"

type ExpenseType = "food_drink" | "tips" | "transportation" | "other"

type FinancialTransactionType = "membership" | "time_purchase"

type SessionKind = "cash" | "tournament"  // discriminator
```

### 5.2 Venue Group

```ts
interface VenueGroup {
  id: string
  userId: string
  name: string              // e.g. "Texas Card House"
  notes?: string
  isArchived: boolean
  createdAt: string
  updatedAt: string
  deletedAt?: string
}
```

A `VenueGroup` is a brand/chain operating multiple locations. Chain-wide memberships and time
purchases attach to the group, not a specific venue.

### 5.3 Venue

```ts
interface Venue {
  id: string
  userId: string
  venueGroupId?: string      // links to a multi-location brand; omit for standalone venues
  name: string
  address?: string
  phone?: string
  currency: CurrencyCode     // defaults to USD; hidden in UI unless changed
  currentHourlyRate?: number // current standard hourly seat charge
  notes?: string
  isArchived: boolean
  createdAt: string
  updatedAt: string
  deletedAt?: string
}
```

### 5.4 Game Configuration

```ts
interface GameConfig {
  id: string
  userId: string
  name?: string               // optional alias; defaults to derived label e.g. "1/2 NLH"
  gameFamily: GameFamily
  bettingStructure: BettingStructure
  stakes: number[]            // [1,2] | [1,2,5] | [5,10,25]
  isArchived: boolean
  createdAt: string
  updatedAt: string
  deletedAt?: string
}
```

### 5.5 Financial Transactions

```ts
interface FinancialTransaction {
  id: string
  userId: string
  type: FinancialTransactionType
  amount: number             // actual cash paid
  venueId?: string           // single-location balance
  venueGroupId?: string      // chain-wide balance (e.g. TCH)
  occurredAt: string
  // membership-only:
  periodStart?: string
  periodEnd?: string
  notes?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
}
```

Money movement *outside* poker buy-ins: memberships, discounted bulk time packages
(`9 hrs for $99` = the **$99 is what's recorded**, not the hours), standard hourly time purchases.
Kept separate from session results. (See §9 Time-Charge Philosophy.)

### 5.6 Sessions (discriminated union)

```ts
interface BaseSession {
  id: string
  userId: string
  kind: SessionKind          // "cash" | "tournament" — explicit discriminator
  venueId: string
  gameConfigId: string
  startedAt: string
  endedAt?: string           // null/undefined => in progress / not closed
  expenses: SessionExpense[] // JSONB
  notes?: string
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

interface SessionExpense {
  id: string                 // local uuid, for stable list keys
  type: ExpenseType
  amount: number
  notes?: string
}

interface CashSession extends BaseSession {
  kind: "cash"
  buyIns: BuyIn[]            // JSONB
  cashOut?: number          // undefined until session closed
}

interface BuyIn {
  id: string
  amount: number
  occurredAt: string
}

interface TournamentSession extends BaseSession {
  kind: "tournament"
  tournamentName?: string
  entries: TournamentEntry[] // JSONB
  payout?: TournamentPayout  // JSONB
}

interface TournamentEntry {
  id: string
  type: "initial" | "reentry" | "rebuy" | "addon"
  amount: number
  occurredAt?: string
}

interface TournamentPayout {
  amount: number
  place?: number
}

type Session = CashSession | TournamentSession
```

**In-progress** is derived: `endedAt == null`. No separate status enum in v1.

---

## 6. Database Schema (Supabase / Postgres)

### 6.1 Tables

```sql
-- Reference data ------------------------------------------------------------
create table venue_group (
  id          uuid primary key,
  user_id     uuid not null references auth.users(id),
  name        text not null,
  notes       text,
  is_archived boolean not null default false,
  created_at  timestamptz not null,
  updated_at  timestamptz not null,
  deleted_at  timestamptz
);

create table venue (
  id                 uuid primary key,
  user_id            uuid not null references auth.users(id),
  venue_group_id     uuid references venue_group(id),
  name               text not null,
  address            text,
  phone              text,
  currency           text not null default 'USD',
  current_hourly_rate numeric,
  notes              text,
  is_archived        boolean not null default false,
  created_at         timestamptz not null,
  updated_at         timestamptz not null,
  deleted_at         timestamptz
);

create table game_config (
  id               uuid primary key,
  user_id          uuid not null references auth.users(id),
  name             text,
  game_family      text not null,
  betting_structure text not null,
  stakes           jsonb not null,          -- number[]
  is_archived      boolean not null default false,
  created_at       timestamptz not null,
  updated_at       timestamptz not null,
  deleted_at       timestamptz
);

create table financial_transaction (
  id             uuid primary key,
  user_id        uuid not null references auth.users(id),
  type           text not null,             -- membership | time_purchase
  amount         numeric not null,
  venue_id       uuid references venue(id),
  venue_group_id uuid references venue_group(id),
  occurred_at    timestamptz not null,
  period_start   timestamptz,
  period_end     timestamptz,
  notes          text,
  created_at     timestamptz not null,
  updated_at     timestamptz not null,
  deleted_at     timestamptz
);

-- Sessions (single table, embedded collections as jsonb) --------------------
create table session (
  id              uuid primary key,
  user_id         uuid not null references auth.users(id),
  kind            text not null,            -- cash | tournament
  venue_id        uuid not null references venue(id),
  game_config_id  uuid not null references game_config(id),
  started_at      timestamptz not null,
  ended_at        timestamptz,
  expenses        jsonb not null default '[]',   -- SessionExpense[]
  notes           text,
  -- cash:
  buy_ins         jsonb,                    -- BuyIn[]
  cash_out        numeric,
  -- tournament:
  tournament_name text,
  entries         jsonb,                    -- TournamentEntry[]
  payout          jsonb,                    -- TournamentPayout
  created_at      timestamptz not null,
  updated_at      timestamptz not null,
  deleted_at      timestamptz
);

create index on session (user_id, started_at desc);
create index on session (user_id, venue_id);
create index on session (user_id, game_config_id);
create index on session (user_id, updated_at);   -- incremental pull
```

### 6.2 Row-Level Security

Apply the same pattern to **every** table:

```sql
alter table session enable row level security;

create policy "own rows - select" on session
  for select using (auth.uid() = user_id);

create policy "own rows - insert" on session
  for insert with check (auth.uid() = user_id);

create policy "own rows - update" on session
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own rows - delete" on session
  for delete using (auth.uid() = user_id);
```

### 6.3 Supabase pitfalls this design avoids

These are the usual "local-first with Supabase" failure modes — calling them out so they don't bite:

- **RLS rejecting inserts.** The `with check (auth.uid() = user_id)` policy means the client *must*
  set `user_id` to the authed user's id on every insert. Set it in the data layer, not the UI.
- **Duplicate rows on re-sync.** Solved by client-generated UUID PKs + `upsert(..., {onConflict:'id'})`.
  Re-sending a row is idempotent.
- **Magic-link redirect in an installed PWA.** The auth callback must redirect to the app's
  origin/scope, and the redirect URL must be whitelisted in Supabase Auth settings. In a
  standalone-display PWA, ensure the callback opens in-app, not a new browser tab.
- **Dexie schema drift.** TS interfaces in §5 are the single source of truth. Generate/define the
  Dexie store schema and the SQL from them; don't maintain three hand-edited copies.
- **Reading through the network.** The UI reads Dexie, never Supabase directly. Supabase is only
  touched by the sync engine.

---

## 7. Computed / Derived Values

All computed on the client from Dexie data. None are stored. Guard every division.

### 7.1 Stake label

```
stakes.join("/")        // [1,2,5] -> "1/2/5"
```

### 7.2 Session profit

```
cash:        profit = (cashOut ?? 0) - sum(buyIns.amount)        // only meaningful once closed
tournament:  profit = (payout?.amount ?? 0) - sum(entries.amount)
```

Total expenses (`sum(expenses.amount)`) are tracked but **excluded from base profit** by default.
Surface a separate "profit after expenses" figure rather than baking expenses into the headline
number (expenses are lifestyle cost, not poker result — keep them visible but distinct).

### 7.3 Duration & rate

```
sessionHours = (endedAt - startedAt) / 3,600,000          // ms -> hours; undefined if open
hourlyRate   = sessionHours > 0 ? profit / sessionHours : null
```

### 7.4 BB/hour (cash only)

Big blind = `stakes[1]`. For triple-blind games (`1/2/5`), `stakes[2]` is a straddle/bring-in, not
the BB — the analytical BB is fixed at index 1.

```
bbPerHour = (stakes[1] > 0 && sessionHours > 0)
          ? profit / stakes[1] / sessionHours
          : null
```

### 7.5 Tournament metrics (aggregate)

```
totalEntries (one tourney) = sum(entries.amount)
ROI       = totalPayouts / totalEntries - 1        // across a filtered set; null if no entries
ITM %     = countOf(sessions where payout.amount > 0) / countOf(tournament sessions)
```

### 7.6 Bankroll curve

Running cumulative sum of session profit ordered by `startedAt`, optionally with
`FinancialTransaction` debits folded in for a "true" overhead-adjusted curve (advanced view).
Bankroll snapshots are derived on the fly from the ordered session list, not stored.

### 7.7 Estimated time overhead (advanced/optional)

```
estTimeCost(session) = sessionHours * (venue.currentHourlyRate ?? 0)
```

Approximation only — see §9.

---

## 8. Screens & UX

### 8.1 Navigation

Bottom tab bar (mobile-first): **Home · Sessions · ⊕ (center FAB) · Tools · Settings**. The
center FAB is always visible and opens the session-entry action menu. Tapping it expands a radial
menu with: New Active Session, Log Completed, Purchase Time, Purchase Membership.

### 8.2 Screen inventory

1. **Home / Dashboard** — current bankroll, bankroll curve with period selector
   (7d/30d/90d/YTD/All), headline stats (period P&L, $/hr, sessions, win rate), an in-progress
   session banner if one is open, and the recent-sessions list.
2. **Log Session (fast entry)** — the friction-critical screen. Segmented **Cash / Tournament**.
   Recently-used **venue** and **game config** surfaced as one-tap chips (most-recent first).
   Cash: buy-in amount, start time (defaults to now). Tournament: buy-in (initial entry), name
   optional. One primary button: **Start Session** (creates an in-progress session) — or **Log
   Completed** for back-filling a finished session in one shot.
3. **Active Session (live)** — running clock since `startedAt`, venue + game header, list of
   buy-ins with **+ Add Buy-In** / **+ Rebuy / Add-on**, current amount invested, quick expense
   add, notes. Primary action: **Cash Out & End** (cash) / **Enter Result** (tournament). Editing
   `startedAt` allowed for the "forgot to start it" case.
   Both formats offer one-tap tips in a fixed two-by-two grid ($1, $2 above $3, $5).
   **Other amount** reveals $4, $10 and custom entry. Show the tip count and total,
   confirm each local save, and allow Undo or removal from collapsed tip history offline.
4. **Session Detail / Edit** — full breakdown: buy-ins/entries, cash-out/payout, expenses,
   duration, profit, $/hr, BB/hr, notes. Editable. Soft-delete from here.
5. **Sessions List** — reverse-chron, filterable (kind, venue, game config, date range,
   win/loss), each row showing venue · game · duration · colored profit. Search.
6. **Stats / Analytics** — see §10. Profit by venue / game / stake, $/hr, BB/hr distribution,
   tournament ROI & ITM, streaks, session-duration analysis. Filter bar shared with Sessions.
7. **Manage** (under More) — Venues, Venue Groups, Game Configs, Financial Transactions
   (time purchases & memberships), Settings, Export/Backup.

### 8.3 Fast-entry flow (the 20-second target)

Open app → **Log** → tap recent venue chip → tap recent game chip → type buy-in → **Start**.
Five taps + one number, no scrolling, no modal stacking. Everything else (expenses, notes, extra
buy-ins) is added later on the Active Session screen. Defaults: venue/game = most recently used;
`startedAt` = now.

### 8.4 Empty & edge states

- First run: no venues/games yet → Log screen offers inline "create venue" / "create game" so the
  user is never dead-ended.
- Open session exists → Home shows a persistent banner; Log requires closing the active
  session before another can start.
- Open session with no `cashOut`/`payout` → excluded from profit analytics, shown as "in progress."

---

## 9. Time-Charge Philosophy (design decision)

The app does **not** do exact seat-time accounting reconciliation. Reasons: prepaid discounted
packages, leftover balances, free/promo hours, time paid from the table stack, and inconsistent
casino tracking systems make exact reconciliation brittle and high-friction.

Instead: actual time purchases are recorded as `FinancialTransaction`s (the dollar amount paid).
Analytics may *optionally* estimate effective hourly overhead using `currentHourlyRate`. This
favors simplicity, consistency, and practical analytics over accounting precision.

---

## 10. Analytics Catalog

**v1 (must-have):**
Overall bankroll curve · total P&L · profit by venue · profit by game family · profit by stake
(game config) · $/hour · BB/hour · tournament ROI · tournament ITM% · session count · win rate ·
average buy-in.

**Phase 2:**
Win/loss streaks · session-duration analysis · variance by game type · profit after time charges ·
profit after memberships · estimated effective hourly overhead · day-of-week / time-of-day splits.

---

## 11. Validation Rules

- `buyIns` must have ≥1 entry before a cash session can be closed.
- Tournament `entries` must have ≥1 `initial` before result entry.
- `amount` fields: positive numbers; reject 0 and negatives on buy-ins/entries (allow `cashOut`/
  `payout` = 0 for busts).
- `endedAt` ≥ `startedAt`.
- `stakes` non-empty, ascending recommended (warn, don't block).
- A session requires `venueId` and `gameConfigId` (create-inline if missing).

---

## 12. Non-Functional Requirements

- **Offline:** full create/read/update/close with no network. Sync is invisible and automatic.
- **PWA:** installable (manifest + icons), standalone display, offline app shell via service
  worker. Works added-to-home-screen on Android/iOS.
- **Performance:** Home and Log interactive in <1s from cold on mid-range mobile. All reads from
  IndexedDB; no network on the render path.
- **Data safety:** The device ledger backup covers pending and synced rows. Daily snapshots
  cover the replica. Session CSV and JSON exports remain separate from recovery.
- **Accessibility:** large tap targets (live entry happens one-handed at a table), high contrast
  (dim rooms), respects reduced-motion.
- **Money:** integers-as-dollars or fixed-precision; never float-accumulate currency in a way that
  drifts. Use a minor-unit or decimal-safe representation.

---

### 12.1 Ledger backup and recovery

- Read all five stores for the active account in a single Dexie transaction. Version 2
  device files retain IDs, original timestamps, integer cents, nested collections,
  live sessions, archives, soft deletions and pending flags. Include a SHA-256 checksum.
- Accept the daily snapshot's version 1 `tables` format using the sync row mappings.
  Reject session-only exports, invalid shapes, missing relationships, duplicate IDs,
  multiple live sessions and any ownership conflict. Never reassign a record.
- Preview additions, updates and retained rows per store. Preserve unsynced changes,
  local deletions and versions with equal or newer timestamps. No inferred deletions
  from missing rows. Require a separate acknowledgement to apply deletion records.
- Recheck the preview against the current account ledger in a single write transaction.
  Abort on intervening changes or write failure. Preserve original versions and queue
  all written rows for the usual background reconciliation after commit.

## 13. MVP Scope & Phasing

**v1 (ship this):** venues · venue groups · game configs · cash sessions · tournament sessions ·
buy-ins/rebuys/add-ons · profit calculations · bankroll curve + core charts · filters · financial
transactions · notes · offline sync · JSON/CSV export.

**Defer:** complex/variance analytics · social features · deep customization · accounting logic ·
hand tracking · multi-currency UI · membership amortization · session pause/resume · tags ·
tournament metadata (guarantee, field size, bounties, satellites).

---

## 14. Venue & Reference Data Lifecycle

Venues, Venue Groups, and Game Configs are **never hard-deleted** in v1. Deletion is a two-step
soft process to preserve session history integrity:

1. **Archive (primary action):** Sets `isArchived = true`. The item disappears from all active
   pickers (new session, filters) but every session that references it still resolves its name
   correctly. Archived items are synced like any other record.

2. **Archive confirmation:** Before archiving, the app counts sessions referencing that item and
   presents a bottom sheet explaining: *"This venue has N sessions. Archiving hides it from active
   lists but all history is preserved."* No session data is touched.

3. **No hard delete in v1.** There is no UI for permanent deletion. Server-side purge of
   soft-deleted rows (via `deletedAt`) is a future ops concern, not a user action.

**UX pattern for Settings lists:**
- Each row is a full-width tap target — tapping anywhere opens the edit form inline above the list.
- Swipe **left or right** on a row to reveal the archive action; a coloured reveal tracks the
  swipe direction and triggers archive (with confirmation sheet) once past the threshold.
- On non-touch devices (mouse/trackpad detected via `(hover: hover) and (pointer: fine)`), an
  archive icon button appears on the right edge of the row on hover as a desktop fallback.
- The Settings tab bar (`Venues / Games / Account / Backup`) is horizontally scrollable and
  independent of the page scroll, so it never clips on narrow viewports.

## 15. Analytics Filter Persistence

Home, Sessions and Analytics detail share filters stored under `global_session_filters:<userId>`.
A session belongs to its device-local start date. Both calendar bounds are inclusive.
Rolling periods include today, so 7d covers today and six earlier dates. Fee dates also
use the local calendar. Timestamps stay in UTC for storage.

---

## 16. Open Questions / Deferred

| # | Topic | Decision |
|---|---|---|
| 1 | Stack | **Resolved** — Vite/React/TS + shadcn/Tailwind + Supabase + Dexie + Recharts |
| 2 | Auth | **Resolved** — Supabase magic link |
| 3 | Storage | **Resolved** — Dexie source-of-truth on device, Supabase backup/sync (§4) |
| 4 | BB definition | **Resolved** — `stakes[1]` always |
| 5 | Sync conflicts | **Resolved** — LWW by `updatedAt`, single-writer (§4.3) |
| 6 | Embedded vs child tables | **Resolved** — JSONB embed for buyIns/entries/expenses (§4.4) |
| 7 | Session time | **Resolved** — `endedAt - startedAt`, no pause/resume |
| 8 | Membership amortization | Deferred — transactions only |
| 9 | Multi-currency | Deferred — model carries `CurrencyCode`, UI hides/defaults USD |
| 10 | Tagging | Deferred — `tags: string[]` addable later without model change |
| 11 | Tournament metadata | Deferred |
| 12 | Import/export | CSV + JSON in v1 (data-safety); spreadsheet integration later |

---

## 17. Guiding Philosophy

A fast personal bankroll journal with strong analytics. **Not** a casino management system, a poker
simulator, or accounting software. The highest-value feature is reliable long-term data
consistency — everything else serves that.
