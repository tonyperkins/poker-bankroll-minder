# Poker Bankroll Minder (PBM)

A personal, **offline-first** poker bankroll tracker built as a mobile-first PWA.
Fast session entry is the product. Everything else — analytics, sync, tools — serves that core.

> **Status:** Active personal use / private beta. Not yet public.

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
| **Export** | Native CSV export (full model, both cash + tournament) and lossless JSON backup |
| **Backups** | Automated weekly Supabase snapshot via GitHub Actions |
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

SQL DDL and RLS policies live in `supabase/`. Apply them via the Supabase dashboard
or `supabase db push` if you have the CLI configured.

---

## Backup

An automated weekly backup runs every **Sunday at 06:00 UTC** via
[`.github/workflows/backup.yml`](.github/workflows/backup.yml).

It fetches all Supabase tables via the REST API and pushes a timestamped JSON file to
`backups/poker-bankroll-minder/` in the **private `tonyperkins/homelab` repo**.
The last 8 snapshots (~2 months) are retained; older files are pruned automatically.
No backup data is committed to this public repo.

**Required repository secrets** (Settings → Secrets → Actions):

| Secret | Value |
|---|---|
| `SUPABASE_URL` | Your Supabase project URL (`https://xxxx.supabase.co`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key from Supabase Dashboard → Settings → API |
| `HOMELAB_PAT` | GitHub Personal Access Token with `repo` write scope on `tonyperkins/homelab` |

To create the PAT: GitHub → Settings → Developer Settings → Personal Access Tokens (fine-grained) →
New token → set repository access to `tonyperkins/homelab` only → grant **Contents: Read and Write**.

To trigger a manual backup: **Actions → Weekly Supabase Backup → Run workflow**.

---

## Import / Export

| Format | Direction | Notes |
|---|---|---|
| **Native CSV** | Export | Full model — both cash & tournament, amounts in cents, JSONB columns for buy-ins/entries/expenses |
| **Native JSON** | Export | Lossless — embeds venue and config objects; suitable for full restore |
| **Legacy CSV** | Import only | Poker Minder third-party format; preserved for migrating historical data |

Access via **Settings → Backup** in the app.

---

## Docs

| File | Purpose |
|---|---|
| [`spec.md`](spec.md) | Full data model, schema, sync architecture, validation, MVP scope — source of truth |
| [`CLAUDE.md`](CLAUDE.md) | AI agent context: architecture decisions, conventions, shipped features |
| [`mockups-deprecated.html`](mockups-deprecated.html) | Original visual mockups (historical reference only) |
