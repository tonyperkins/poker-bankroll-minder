# Poker Bankroll Minder (PBM)

A personal, **offline-first** poker bankroll tracker built as a mobile-first PWA.
Fast session entry is the product. Everything else — analytics, sync, tools — serves that core.

---

## Features

| Area | What's shipped |
|---|---|
| **Sessions** | Cash & tournament logging, rebuys/add-ons, buy-in tracking, live session card |
| **Analytics** | P/L curve, $/hr, BB/hr, win rate, avg buy-in, time played, profit by venue & stake — all derived client-side |
| **Filters** | Global filter system (date range, venue, stakes, game type) persisted across tabs |
| **Expenses** | Per-session expenses with quick-tip CTAs ($1–$10), itemised delete |
| **Poker Tools** | Odds calculator (exact enumeration for flop/turn/river, MC fallback for pre-flop), chip chop calculator |
| **Sync** | Dexie (IndexedDB) ↔ Supabase background sync — UI never awaits the network |
| **Import** | Preview and restore ledger backups or import legacy Poker Minder CSV |
| **Export** | Account-scoped CSV and JSON session exports |
| **Backups** | Offline device backups and daily Supabase snapshots |
| **Auth** | Supabase magic-link — no passwords |

---

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 18 + TypeScript (Vite) |
| UI | shadcn/ui + Tailwind CSS |
| Charts | Recharts |
| Local DB | Dexie.js (IndexedDB) — source of truth |
| Cloud DB | Supabase (Postgres + RLS) — sync replica |
| Auth | Supabase magic-link |
| PWA | Vite PWA plugin (Workbox) |
| CI/CD | GitHub Actions |

---

## Architecture — key decisions

- **Dexie is the source of truth.** The UI reads and writes Dexie only. Supabase is a replica
  reconciled in the background. The render path never awaits the network.
- **Client-generated UUIDv4 PKs** make every write idempotent (`upsert on conflict: id`).
- **Last-write-wins** by `updatedAt` (epoch-ms), whole-record. No CRDTs.
- **Soft deletes** via `deletedAt` — nothing is hard-deleted client-side.
- **`buyIns`, `entries`, `expenses`** are JSONB on the session row — not child tables.
  A session is one atomic syncable unit.

Full architecture detail: [`spec.md`](spec.md)

---

## Local development

```bash
# 1. Install dependencies
cd app && npm install

# 2. Copy env template and fill in your Supabase credentials
cp .env.example .env.local   # set VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY

# 3. Start dev server
npm run dev
```

The app runs at `http://localhost:5173` and hot-reloads.

### Supabase / database setup

For an existing installation of the initial schema, apply only
[`002_guard_newer_writes.sql`](supabase/migrations/002_guard_newer_writes.sql) in the Supabase SQL editor
before deploying the client. The five update triggers keep the server row when an incoming
timestamp is older or equal. Check that all five tables have a `pbm_keep_newer_record` trigger.
The client reads the winning row from each upsert.

For a new database, apply [the initial schema](supabase/migrations/001_initial_schema.sql)
and then migration 002. Version 000 is an inert placeholder to preserve migration history.
The destructive reset lives in `supabase/dev/reset.sql` for disposable databases only.
Never run the reset or a historical copy of migration 000 on an existing ledger.

### Offline operation and regression tests

Open the updated app while online and signed in once to cache the app shell and public
project settings. A returning player can log sessions using the account stored on that
device during a network outage. Reconnect and check **More → Account** before switching
devices. If records are pending, keep the browser data intact. A project URL change blocks
sync until the deployment points to the expected project again.

Run from `app/` with Chromium installed for Playwright. To use a system browser, set
`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to its executable path. These tests use synthetic
records and a simulated Supabase project. The production checks require a runtime-only build.

```bash
npm run test:e2e -- reliability.spec.ts sync.spec.ts backup.spec.ts
VITE_SUPABASE_URL='' VITE_SUPABASE_ANON_KEY='' npm run build
PBM_PWA=1 npm run test:e2e
```

---

## Backup

### Save a device copy

Use **More → Import / Export → Download backup**. Save the `pbm-ledger-*.json` file
outside the browser, preferably in encrypted storage. It contains private notes and
financial history in plain text. The SHA-256 checksum detects accidental edits, but
anyone with the file can recompute it. Use only files you trust.

Version 2 includes the signed-in player's saved sessions (including live play), fees,
venues, groups and game configurations in one local snapshot. It includes unsynced
changes, archived items and deletion records. Finish saving any open forms first.
Sign-in credentials, device preferences and unsaved drafts are excluded. A device
can back up only the data it holds. Before retiring a phone, check **More → Account**
and save a copy even if sync is failing. Never clear the only device with pending edits.

### Recover a lost device or missing records

1. Stop editing on other devices. Save a fresh device copy on each surviving device.
   On a replacement device, sign in online to the **same account**. Let the first sync
   finish if possible. A previously configured device can also restore offline.
2. Choose **More → Import / Export → Preview restore** and select a device backup
   or an unzipped daily snapshot. Check the account, capture time, counts, finished
   session profit and separate fee total. The totals describe the file before merging.
   Cancel to leave the ledger unchanged.
3. Review **Add**, **Update** and **Keep**. A missing ID is added. A newer file version
   may replace a clean, older row. Pending local edits, local deletions, equal or newer
   local versions and rows absent from the file stay untouched. Review any deletion
   records carefully before accepting the extra confirmation. They can hide older
   records after sync. A stale preview must be opened again.
4. Tap **Restore**. The app writes all changes together on the device. Saved versions
   retain their IDs and timestamps. Repeating the same restore adds no duplicates.
   Reconnect, use **More → Account → Sync now**, and verify there are no pending
   records. Newer server versions still win. Check Sessions with filters cleared,
   Fees, venues and the live session before resuming play on another device.

### Use the daily Supabase snapshot after an outage

1. Open the private [backup workflow](https://github.com/tonyperkins/homelab/actions/workflows/pbm-backup.yml)
   (scheduled daily at 06:17 UTC). Choose a successful run before the incident, check
   its expiration and download `pbm-supabase-backup-<run-id>`. Unzip it privately.
2. Check `pbm-backup-YYYY-MM-DD.json` for `version: 1`, the expected `exportedAt` and
   all five arrays in `tables`. Compare counts for `session`, `financial_transaction`,
   `venue`, `venue_group` and `game_config` with the run log and a known good ledger.
   The external script uses one limited request per table. A successful run alone
   cannot prove completeness. Investigate suspicious cutoffs or missing records.
   Changes that never reached Supabase require a device backup.
3. Use the recovery steps above. The app accepts a single account's snapshot and
   rejects mixed owners, missing references and invalid amounts. If a file fails,
   keep the original intact and try another verified copy. For a recovery drill,
   stop at preview on a real device. Exercise writes only with disposable fixtures.

**Recovery limits.** This merges ledger data and does not restore Auth, schema or
the Supabase project. If the database is missing, restore the original project,
account identity, schema, RLS and migration 002 before reconnecting devices. If
that is impossible, preserve local copies for administrator-led recovery. A newer
erroneous edit or deletion must be reviewed separately. Do not rewrite timestamps,
substitute user IDs, run the development reset or clear browser storage to force a restore.

---

## Import / Export

| Format | Direction | Notes |
|---|---|---|
| **Ledger JSON v2** | Backup and restore | All five stores, including pending edits |
| **Daily snapshot v1** | Restore | All five Supabase tables for one account |
| **Native CSV** | Export | Full model — both cash & tournament, amounts in cents, JSONB columns for buy-ins/entries/expenses |
| **Native JSON** | Export | Sessions with venue and game configuration details. Excludes fees and venue groups |
| **Legacy CSV** | Import only | Poker Minder third-party format; preserved for migrating historical data |

Use **More → Import / Export**. Session exports are for analysis. The separate
legacy CSV importer starts immediately when a file is selected.

---

## Docs

| File | Purpose |
|---|---|
| [`spec.md`](spec.md) | Full data model, schema, sync architecture, validation, MVP scope — source of truth |
| [`AGENTS.md`](AGENTS.md) | AI agent context: architecture decisions, conventions, shipped features |
| [`mockups-deprecated.html`](mockups-deprecated.html) | Original visual mockups (historical reference only) |
