# Poker Bankroll Minder — Code Review

_Original review: 2026-06-03 · Reviewer: Claude (Opus 4.8) · Branch: `main` @ `7fe8399`_
_Follow-up review: 2026-06-05 · Reviewer: Claude (Composer)_
_Remediation tracked through 2026-06-05_

## Scope

Full review of the application in `app/` (~7,800 lines TS/TSX), the Supabase
schema (`supabase/migrations/`), the backup script, and CI. Focus: correctness,
the offline-first sync engine, data integrity, and maintainability. Reviewed
against the architecture in `CLAUDE.md` / `spec.md`.

---

## Remediation Status

| # | Severity | Finding | Status |
|---|----------|---------|--------|
| C1 | 🔴 Critical | Build broken — 19 TS errors including 2 real runtime bugs | ✅ **Fixed** `cd85033` |
| C2 | 🔴 Critical | Unbounded `select('*')` → silent truncation + orphan deletion | ✅ **Fixed** `cd85033` |
| H1 | 🟠 High | `useBootstrap.ts` dead / duplicate sync wiring | ✅ **Fixed** 2026-06-05 — file deleted |
| H2 | 🟠 High | AnalyticsPage dead vars — ROI/ITM computed but never rendered | ✅ **Fixed** `cd85033` |
| H3 | 🟠 High | No automated tests | ⏳ **Partial** — Playwright screenshot E2E exists; no Vitest unit tests for sync/evaluator |
| H4 | 🟠 High | Hamburger nav via `onClickCapture` string-sniffing | ✅ **Resolved** — removed; settings/tools moved to **More** tab |
| H5 | 🟠 High | Multiple open sessions allowed → invisible orphan sessions | ✅ **Fixed** 2026-06-05 — v1 locked to one; multi-session deferred |
| H6 | 🟠 High | No CI for build/lint | ✅ **Fixed** 2026-06-05 — `.github/workflows/ci.yml` |
| M1 | 🟡 Medium | `useState` used as fire-once side effect (`QuickRecordFeeModal`) | ⏳ Deferred |
| M2 | 🟡 Medium | Date filtering mixes UTC-midnight and local interpretation | ⏳ Deferred |
| M3 | 🟡 Medium | CSV import deterministic ID can collide | ⏳ Deferred |
| M4 | 🟡 Medium | CSV import `new Date(arbitraryString)` | ⏳ Deferred |
| M5 | 🟡 Medium | `ToolsPage.tsx` is a ~957-line monolith | ⏳ Deferred |
| M6 | 🟡 Medium | Pull can overwrite `_dirty` record on timestamp tie | ✅ **Fixed** `cd85033` |
| M7 | 🟡 Medium | `scheduleSync()` push-only — cross-device pull lags up to 5 min | ⏳ Noted / acceptable for single-user |
| M8 | 🟡 Medium | Tournament ROI/ITM not rendered on Analytics | ⏳ Deferred (spec §7) |
| M9 | 🟡 Medium | Production JS bundle ~1 MB — no code-splitting | ⏳ Deferred |
| L1 | 🟢 Low | ESLint errors not in CI | ✅ **Fixed** 2026-06-05 — lint in CI; all errors cleared |
| L2 | 🟢 Low | Stale `eslint-disable` directive in `sync.ts` | ✅ **Fixed** `cd85033` |
| L3 | 🟢 Low | `_syncStatus` index in dropped v1 schema | ⏳ Noted / harmless |
| L4 | 🟢 Low | `generateUUID` fallback not cryptographically random | ⏳ Noted / acceptable |
| L5 | 🟢 Low | Backup commits data into repo — must move if repo goes public | ⏳ Documented in `CLAUDE.md` + `README.md` |
| L6 | 🟢 Low | No secrets committed — `.env.local` untracked | ✅ No action needed |
| L7 | 🟢 Low | 5-minute sync interval hard-coded | ✅ **Fixed** 2026-06-05 — only in `SyncContext` now (`useBootstrap` removed) |

---

## Summary (current state — 2026-06-05)

**Grade: B+** — production-quality for single-user personal use; needs test coverage
and a few hardening items before broader release.

The architecture is sound and faithfully implements the spec: Dexie as the
read/write source of truth, Supabase as a replica, client-generated UUIDs,
idempotent upserts, last-write-wins by `updatedAt`, soft deletes, JSONB-embedded
session collections, and integer-cent money. The sync engine's FK-ordering logic
is genuinely thoughtful. Money handling and the analytics guards are clean.

`npm run build` and `npm run lint` both pass on a clean tree. CI now runs both
on every push/PR to `main`.

**Remaining headline gaps:** Vitest unit tests for sync FK ordering and the poker
evaluator; date-filter timezone consistency; `ToolsPage` extraction; tournament
analytics (ROI/ITM) on the Home tab.

---

## Follow-up review (2026-06-05)

Second pass across the full `app/` codebase, `supabase/migrations/`, backup
script, and workflows. Confirms prior critical fixes (C1, C2, M6) remain in
place and identifies new/updated items below.

### What improved since the original review

- **Build is healthy** — `tsc -b && vite build` succeeds.
- **Navigation refactor** — brittle hamburger DOM sniffing (H4) is gone; explicit
  **More** tab navigation replaced it.
- **Playwright E2E** — screenshot + data-setup specs exist under `app/e2e/`
  (dev-only `?test=true` auth bypass). Not a substitute for unit tests but
  better than zero automation.
- **Pull truncation guard** — `PULL_LIMIT = 10_000` + skip orphan-deletion when
  response is truncated (C2 fix holds).

### Fixes applied in this session (2026-06-05)

1. **CI workflow** (H6, L1) — `.github/workflows/ci.yml` runs `npm ci`, `npm run lint`,
   and `npm run build` on push/PR to `main`. Placeholder Supabase env vars satisfy
   the Vite client at build time.
2. **Deleted `useBootstrap.ts`** (H1, L7) — duplicate sync lifecycle removed;
   `SyncContext.tsx` is the sole owner.
3. **Single open session guard** (H5) — `assertNoOpenSession()` in
   `startCashSession` / `startTournamentSession`; `useOpenSession()` hook;
   `NewSessionSheet` shows a banner and disables Start when a live session exists.
   Multi-session play is a known future requirement; v1 intentionally locks to one.
4. **Lint cleanup** — cleared all ESLint errors (`no-explicit-any`, unused vars);
   added `src/types/window.d.ts` for `window.__ENV__` and `window.db` typing.

### Open recommendations (priority order)

| Priority | Item | Notes |
|----------|------|-------|
| 🟠 High | H3 — Add Vitest + first unit tests | Sync FK ordering, `sessionProfit`, 3–5 equity scenarios |
| 🟡 Medium | M1 — Fix `useState` side effect in `QuickRecordFeeModal` | Use `useEffect` |
| 🟡 Medium | M2 — Date boundary UTC/local | Affects midnight-session users |
| 🟡 Medium | M3/M4 — CSV import edge cases | Document or harden |
| 🟡 Medium | M5 — Extract `src/lib/poker/` from `ToolsPage` | Enables evaluator tests |
| 🟡 Medium | M8 — Surface tournament ROI/ITM | Spec §7 |
| 🟡 Medium | M9 — Code-split `ToolsPage` / Recharts | ~1 MB JS chunk |
| 🟢 Low | L3 | Harmless v1 schema comment cleanup |

### Multi-session note (product)

Concurrent live sessions (multi-tabling) are a valid use case for a public
release. v1 locks to **one** open session (any kind) because the UI only surfaces
a single live card via `useOpenSession()` / `.find()`. A future release should:
remove `assertNoOpenSession`, show multiple active cards, and revisit analytics
exclusion of in-progress sessions.

---

## 🔴 Critical (original — resolved)

### C1. The committed build is broken ✅ Fixed `cd85033`

`npm run build` previously failed with 18 TypeScript errors including real
runtime bugs (`StatsCard` `gameType`, missing `csvUtility` imports). All cleared;
build passes.

### C2. Unbounded `select('*')` in `pullEntity` ✅ Fixed `cd85033`

PostgREST 1000-row default cap + orphan reconciliation could delete local rows
that still existed remotely. Fixed with `.limit(10_000)` and truncation gate.

---

## 🟠 High

### H1. `useBootstrap.ts` dead, duplicate sync wiring ✅ Fixed 2026-06-05

File deleted. `SyncProvider` in `SyncContext.tsx` owns the sync lifecycle.

### H2. AnalyticsPage tournament analytics never rendered ✅ Fixed `cd85033`

Dead computed vars removed. ROI/ITM deferred to a future tournament panel.

### H3. Insufficient automated test coverage ⏳ Partial

Playwright screenshot E2E tests exist (`app/e2e/screenshots.spec.ts`,
`data-setup.spec.ts`) but **no Vitest unit tests** cover:

- Sync FK ordering (`pushEntity`, `ensureParentsDirty`, reconciliation)
- Poker hand evaluator / odds calculator accuracy claims
- `sessionProfit` / money round-trip

**Recommendation:** Add Vitest. Start with sync FK ordering, known equity
scenarios, and `parseCents` / `sessionProfit` guards.

### H4. Hamburger navigation via DOM sniffing ✅ Resolved

The `onClickCapture` + lucide class-string hack in `App.tsx` no longer exists.
Settings, tools, and account live under the **More** bottom-tab with explicit
`MenuRow` navigation (`MorePage.tsx`).

### H5. Multiple open sessions → invisible orphans ✅ Fixed 2026-06-05

Previously `startCashSession` / `startTournamentSession` had no guard;
`useOpenCashSession` used `.find()` so extra open sessions were orphaned in the
UI.

**Fix applied:**
- `assertNoOpenSession(userId)` throws `OpenSessionError` before any start write
- `useOpenSession()` live-query hook for UI
- `NewSessionSheet` banner + disabled Start button when a live session exists

### H6. No CI for build/lint ✅ Fixed 2026-06-05

Added `.github/workflows/ci.yml` — runs on push/PR to `main`.

---

## 🟡 Medium

### M1. `useState` used as a fire-once side effect ⏳ Deferred

`App.tsx` (`QuickRecordFeeModal`) uses `useState(() => { db... })` to load the
last-used venue. Should be `useEffect`.

### M2. Date filtering mixes UTC-midnight and local interpretation ⏳ Deferred

`filterSessions.ts` parses `"YYYY-MM-DD"` as UTC midnight while session
timestamps are local ISO strings. Midnight-edge sessions can fall on the wrong
day for non-UTC users.

### M3. CSV import: deterministic session ID can collide ⏳ Deferred

Key `userId:startedAt:kind` collides for multi-tabling or date-only CSV rows.

### M4. CSV import relies on `new Date(arbitraryString)` ⏳ Deferred

Invalid date strings throw on `.toISOString()`; row is lost.

### M5. `ToolsPage.tsx` is a ~957-line monolith ⏳ Deferred

Extract pure poker logic to `src/lib/poker/` with unit tests.

### M6. Pull overwriting `_dirty` on timestamp tie ✅ Fixed `cd85033`

Pull now skips remote overwrite when local `_dirty` is true.

### M7. `scheduleSync()` is push-only ⏳ Noted

Debounced writes call `pushDirty()` only. Full `syncNow` (push + pull) runs on
login, reconnect, and 5-minute interval. Acceptable for single-device; consider
pull-on-debounce if multi-device latency matters.

### M8. Tournament ROI/ITM not on Analytics home ⏳ Deferred

Cash-focused metrics are solid; spec §7 tournament headline stats not yet rendered.

### M9. Large production bundle ⏳ Deferred

~999 KB minified JS (~286 KB gzip). `ToolsPage` + Recharts are likely culprits.
Dynamic import from the More tab would help.

---

## 🟢 Low / Nits

- **L1.** ✅ **Fixed** 2026-06-05 — ESLint in CI; all errors cleared (6 `react-refresh` warnings remain, non-blocking).
- **L2.** ✅ **Fixed** `cd85033`
- **L3.** ⏳ `db.ts` v1 schema references `_syncStatus`; harmless
- **L4.** ⏳ `generateUUID` `Math.random()` fallback — acceptable
- **L5.** ⏳ Backup JSON in repo — documented risk if public
- **L6.** ✅ No secrets in repo
- **L7.** ✅ **Fixed** 2026-06-05 — interval only in `SyncContext` (was duplicated in deleted `useBootstrap`)

---

## What's done well

- **Faithful spec implementation.** Dexie-as-source-of-truth, idempotent upserts,
  soft deletes, JSONB session embedding, integer-cent money; UI never awaits
  network on the save path.
- **Sync FK ordering** (`ensureParentsDirty` / `reMarkParentsDirty` /
  `repairOrphanedFKs` + attempted/confirmed-ID gating in `pushEntity`) is
  carefully designed for FK-constrained push ordering.
- **Money discipline.** `money.ts` keeps sums in integer cents; `sessionProfit`
  documents open/busted cases; expenses tracked separately per spec §7.2.
- **Analytics guards.** Every ratio in `analytics.ts` guards its divisor.
- **RLS** per-table with `using` + `with check` on insert/update.
- **Deployment.** Docker runtime `env-config.js` injection — credentials not
  baked into the image.
- **Clear comments.** Sync and schema files explain the *why*.

---

## Remaining work (open items)

| Priority | Item | Notes |
|----------|------|-------|
| 🟠 High | H3 — Vitest + first unit tests | Sync FK + evaluator + money |
| 🟡 Medium | M1 — `useEffect` in `QuickRecordFeeModal` | Trivial |
| 🟡 Medium | M2 — Local-day date filtering | Midnight-edge users |
| 🟡 Medium | M3/M4 — CSV import hardening | Document or fix |
| 🟡 Medium | M5 — Extract `src/lib/poker/` | Enables H3 |
| 🟡 Medium | M8 — Tournament ROI/ITM on Analytics | Spec §7 |
| 🟡 Medium | M9 — Code-split heavy routes | Bundle size |
| 🔮 Future | Multi-session support | Remove single-session lock; multi active cards |
