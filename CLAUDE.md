# Poker Bankroll Minder

A personal, offline-first poker bankroll tracker. Mobile-first PWA. Single user (today),
multi-user-ready data model. Fast session entry is the product; everything serves data consistency.

## Canonical docs

- **`spec.md`** — the source of truth. Full data model, schema, sync architecture, screens,
  computed values, validation, MVP scope. Read it before writing code.
- **`mockups-deprecated.html`** — original visual reference for the six core screens (dark,
  data-forward). Kept for historical context; the live app is the current design reference.

## Stack (resolved — do not relitigate)

React + TypeScript (Vite) · shadcn/ui + Tailwind · Recharts · Vite PWA plugin (Workbox) ·
Dexie.js (IndexedDB) · Supabase (Postgres + Auth + RLS) · Supabase magic-link auth.

## Architecture decisions to respect (these are settled; see spec §4)

- **Dexie is the source of truth the UI reads and writes. Supabase is a replica.** The UI must
  NEVER await the network on the render or save path. A background engine reconciles Dexie↔Supabase.
- **Client-generated UUIDv4 PKs** on every record → all writes are idempotent `upsert(onConflict:id)`.
- **Last-write-wins** by `updatedAt` (epoch-ms comparison), whole-record. Single writer; no
  field-level merge, no CRDTs. Do not add PowerSync/ElectricSQL — out of scope for a single-user,
  tiny dataset.
- **Full reconciliation pull** — after upserting remote records, the pull removes local records that
  no longer exist in Supabase (unless `_dirty`). This handles cross-device hard-deletes.
- **Sync mutex** — `_syncing` coalesces overlapping triggers into a follow-up cycle.
- **Soft deletes** via `deletedAt`. Never hard-delete client-side.
- **CSV import idempotency** — `generateDeterministicUUID(namespace, key)` produces stable IDs so
  re-importing the same CSV is a no-op. A pre-insert guard also skips existing IDs.
- **`buyIns`, `entries`, `expenses` are JSONB columns on the `session` row** — not child tables.
  A session is one atomic syncable unit.
- **RLS on every table**; client must set `user_id = auth.uid()` on insert (spec §6.2–6.3).

## Data model

TypeScript interfaces in spec §5 are the single source of truth for both the Dexie store schema
and the SQL DDL. Don't maintain divergent hand-edited copies — derive both from these types.
`Session` is a discriminated union on `kind: "cash" | "tournament"`.

## Conventions

- Money: decimal-safe / minor-unit representation. Never float-accumulate currency.
- Stake label is derived from `stakes: number[]` (`[1,2,5] → "1/2/5"`); never stored as canonical.
- BB for BB/hour is always `stakes[1]` (index 2 is a straddle/bring-in, not the BB).
- All computed values (profit, $/hr, BB/hr, ROI, ITM, bankroll curve) are derived client-side from
  Dexie; none are persisted. Guard every division (spec §7).
- In-progress session = `endedAt == null`. No pause/resume, no status enum in v1.

## MVP scope (spec §13)

Venues, venue groups, game configs, cash + tournament sessions, buy-ins/rebuys/add-ons, profit,
bankroll curve + core charts, filters, financial transactions, notes, offline sync, JSON/CSV export.
Deferred: variance analytics, tags, multi-currency UI, membership amortization, tournament metadata.

## Deferred / abandoned

- **Back-swipe-to-close modals**: attempted via `history.pushState` / `popstate`. The browser
  history API cannot reliably clean up dummy entries without an async `history.back()` call that
  races against the next modal mounting. Removed entirely — do not re-attempt this approach.

## Deployment and rollback — 2026-12-14

Applied `002_guard_newer_writes.sql` directly to production via Supabase CLI.
Verified all five update triggers, row-level security and unchanged row counts.
Ledger backup and restore requires no additional migration. Check the running
`pbm-web` image's `org.opencontainers.image.revision` label for the deployed
commit. Update the Dockhand checkout to that revision before rebuilding there.
For first use, sign in online and wait for offline readiness.

The previous mobile release `poker-bankroll-minder:mobile-ef1e24a` (`84e22dfeedfc`)
passed the Account layout and offline restart checks. To roll back the ledger
backup release, tag that image as `poker-bankroll-minder:latest`,
then use the existing Dockhand Compose project and `.env.dockhand` to run
`up --no-build --no-deps --pull never --force-recreate --wait web`.
Check container health and the public app after switching.

## Shipped features (post-MVP — current state of the app)

### Navigation
- **Bottom tab bar**: `Home` | `Sessions` | `[+ FAB]` | `Fees` | `More` — no Settings tab.
- **More page** (`src/pages/MorePage.tsx`): grouped menu list; each row opens a full-screen
  `SubPage` slide-in (Analytics detail, Poker Tools, Venues, Game Configs, Import/Export, Account).
- **Hamburger drawer** (slide from left): contains all Settings shortcuts (Venues, Game Configs,
  Account, Import/Export) each with icon + description + chevron, plus Theme toggle.
  Each shortcut deep-links directly into the relevant Settings sub-section.
- **Settings page** (`src/pages/SettingsPage.tsx`): full-screen slide-from-right overlay;
  accepts `onClose` + optional `initialSection` prop. Without `initialSection` it shows a
  grouped list of sections; with it, opens that sub-section directly. Back button behaviour:
  if opened via drawer shortcut (`initialSection` set) → back closes the overlay entirely;
  if opened from the list (user tapped a row) → back returns to the list.
- **Hamburger trigger**: opens the drawer; settings and tools now live under the **More** tab via explicit `MenuRow` navigation in `MorePage.tsx`.

### FAB speed-dial (`src/pages/sessions/AddSessionFAB.tsx`)
- Opens 5 actions: New Active Session, New Played Session, Purchase Time, Purchase Membership, New Note.
- Menu items arc to the **right** — icon buttons form a curved column; labels are absolutely
  positioned to the left of each button (`right: calc(100% + 10px)`).
- Arc offsets (bottom → top): `0px → 10px → 28px → 52px → 80px` translateX.
- Icon column is centered on the FAB button in the nav bar; labels extend leftward and never clip.

### Global filter system
- `FilterContext` (localStorage-persisted) drives both the **Home (Analytics)** and **Sessions** tabs.
- `SessionFilterBar` is always visible; sheet-level filters (date range, venue, stakes, game type)
  show a clear × only when those specific options are set (format pill toggles are excluded).
- `filterSessions()` is a pure util; pages never filter inline.

### Home tab / Analytics (`src/pages/AnalyticsPage.tsx`)
- **StatsCard** — summary row at top (P/L, session count, win rate, $/hr, avg buy-in, time played).
- **Bankroll curve** — collapsible area chart (Recharts), respects active filters.
- **Profit by Venue** — `ProfitBreakdownCard` using `profitByVenue()` from `src/lib/analytics.ts`.
- **Profit by Stake** — `ProfitBreakdownCard` using `profitByStake()` from `src/lib/analytics.ts`.
- Both breakdown cards only include finished sessions (`endedAt` set); venue/config maps are memoized.

### Shared StatsCard (`src/components/StatsCard.tsx`)
Rendered identically on both Home and Sessions tabs:
- Row 1: Total P/L (hero) | Sessions count (right) | Win Rate (right)
- Row 2: $/hr (left) | Avg Buy-in (center) | Time Played (right) — `flex justify-between`
- Filter summary strip: blue chips for active date/venue/stakes/game-type filters
- `formatDuration` outputs hours+minutes only (`232h 15m`), no days.

### Live session card (ActiveSessionCard / ActiveTournamentCard)
- Both cards share `QuickTip.tsx`. Keep $1 and $2 in the larger top row and $3 and $5 below.
  These four amounts covered 411 of 420 recorded tips. Fixed positions make repeated taps easier.
  Keep growing lists and the pending-sync notice below the buttons.
- **Other amount** offers $4, $10 and custom entry. Guard repeated adds and removals separately
  for 400 ms so an accidental double tap is ignored and immediate Undo still works.
- **Undo** checks the latest tip ID inside the local transaction. **Tip history** opens newest
  first and supports removing a specific tip. Both operations require a live session.
- Default expense type: `tips` (not food_drink).
- Card lives on the **Sessions tab** (removed from Home/Analytics tab).

### Club Fees Ledger (`src/pages/TransactionsPage.tsx`)
- Lives on the **Fees** bottom tab — rendered inline as a normal page, not a modal overlay.
- No sticky count pill at top. Instead: **total count pill** (Receipt icon + number) lives inside
  the KPI card header row next to "Total Fees Spent".
- **KPI card**: total spend + count pill + split breakdown (Memberships / Time Purchase) each with
  colored icon (purple `CreditCard` / blue `Clock`).
- **Transactions grouped by calendar month** with month-total subtotal in the divider.
- **Month header** shows: label · per-month entry count · divider line · month total.
- Each row: type icon, name, venue badge, date + formatted period range, amount, delete button.
- `onClose` prop retained (typed `_onClose`) for API compatibility; unused in tab context.

### New Session Sheet — last-used preferences
- `localStorage` key `new_session_prefs:<userId>` persists format, venueId, gameConfigId, buyIn.
- Prefs written only on successful Start Session; cancelled opens do not overwrite.
- Falls back gracefully to first valid option if a saved ID has been deleted.

### Poker Tools — Odds Calculator accuracy
- **Exhaustive enumeration** for all post-flop scenarios (≤ 200k runouts):
  - River: 1 combo · Turn: 44 · Flop: 990 — all exact.
- **Monte Carlo fallback** (corrected Fisher-Yates, 20k iterations) for pre-flop with many players.
- Hand evaluator uses consistent base-15 powers to prevent kicker scoring collisions.
- Results match PokerNews / 888 / CoinPoker reference calculators exactly for flop+.

### Card picker UX (ToolsPage)
- Rank digits are `text-xl font-black`; suit symbol unchanged (`text-base`).
- Picker flyout has no height cap — all 4 suit rows visible; horizontal scroll per row.

### Backup system (`homelab/scripts/pbm-backup.mjs` + `homelab/.github/workflows/pbm-backup.yml`)
- **Daily GitHub Actions workflow** in the private `tonyperkins/homelab` repo runs at 06:17 UTC.
- Fetches all Supabase tables via REST API (`session`, `venue`, `game_config`,
  `venue_group`, `financial_transaction`) using `PBM_SUPABASE_SERVICE_ROLE_KEY` secret in homelab.
- Stores a `pbm-supabase-backup-<run-id>` recovery artifact. Check its expiration on the run.
- This repo has **no backup script and no backup workflow** — `backups/` is gitignored here.

### Import / Export (`src/lib/csvUtility.ts`)
- **Ledger recovery** lives in `app/src/lib/backup.ts` and `backupFormat.ts`.
  Device JSON v2 covers the active account's five stores, including unsynced edits.
  Daily snapshot v1 uses the existing sync row mappings. Keep separate from the
  session exports. See the recovery steps in `README.md`.
- Restore is a previewed, atomic merge. Never overwrite pending edits, local
  deletions or equal/newer versions. Preserve original timestamps and queue
  restored records for sync. Never reset the database to test recovery.
- `exportSessionsCSV(userId)` — native model CSV; covers cash + tournament; amounts in integer
  cents; JSONB columns for `buyIns`, `entries`, `expenses`. Filename: `pbm-sessions-<ts>.csv`.
- `exportSessionsJSON(userId)` — session export with embedded venue/config objects.
  Filename: `pbm-sessions-<ts>.json`. Version `1` excludes club fees and venue groups.
- `importSessionsCSV()` — **legacy Poker Minder third-party format only**; intentionally
  preserved for migrating historical data. Do not remove or alter this function.
- UI lives in `src/pages/settings/BackupTab.tsx` under More → Import / Export.
