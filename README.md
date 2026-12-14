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
| **Import** | Legacy CSV import (Poker Minder format) |
| **Export** | Account-scoped CSV and JSON session exports |
| **Backups** | Daily Supabase snapshot (workflow in private homelab repo) |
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
npm run test:e2e -- reliability.spec.ts sync.spec.ts
VITE_SUPABASE_URL='' VITE_SUPABASE_ANON_KEY='' npm run build
PBM_PWA=1 npm run test:e2e
```

---

## Backup

The private [homelab workflow](https://github.com/tonyperkins/homelab/actions/workflows/pbm-backup.yml)
runs daily at 06:17 UTC. Download the `pbm-supabase-backup-<run-id>` artifact from a successful
run before it expires. Check the run for the effective retention period. Verify `exportedAt`,
version 1, and row counts for `session`, `financial_transaction`, `venue`, `venue_group`
and `game_config` under `tables`. Keep this data private. Only records that reached Supabase
can appear in these snapshots. Recovery requires a separate database restore procedure.

---

## Import / Export

| Format | Direction | Notes |
|---|---|---|
| **Native CSV** | Export | Full model — both cash & tournament, amounts in cents, JSONB columns for buy-ins/entries/expenses |
| **Native JSON** | Export | Sessions with venue and game configuration details. Excludes fees and venue groups |
| **Legacy CSV** | Import only | Poker Minder third-party format; preserved for migrating historical data |

Use **More → Import / Export**. The app accepts only legacy Poker Minder CSV for import.

---

## Docs

| File | Purpose |
|---|---|
| [`spec.md`](spec.md) | Full data model, schema, sync architecture, validation, MVP scope — source of truth |
| [`AGENTS.md`](AGENTS.md) | AI agent context: architecture decisions, conventions, shipped features |
| [`mockups-deprecated.html`](mockups-deprecated.html) | Original visual mockups (historical reference only) |
