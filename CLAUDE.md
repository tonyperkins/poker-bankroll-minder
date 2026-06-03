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
- **Sync mutex** — a `_syncing` flag prevents overlapping sync cycles from interval/online/debounce.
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

## Suggested build order

1. TS types (spec §5) → Dexie schema + Supabase DDL/RLS (spec §6).
2. Data-access layer over Dexie + the sync engine (spec §4.3) — get offline-first solid first.
3. Magic-link auth + the RLS-safe insert path.
4. Log → Active Session → close flow (the fast-entry core), then Sessions list + detail.
5. Dashboard + analytics last (all derived; cheap once data flows).
