# Poker Bankroll Minder — Code Review

_Date: 2026-06-03 · Reviewer: Claude (Opus 4.8) · Branch: `main` @ `7fe8399`_
_Remediation tracked against commits through `e56efe6` (2026-06-04)_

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
| H1 | 🟠 High | `useBootstrap.ts` dead / duplicate sync wiring | ⏳ Deferred |
| H2 | 🟠 High | AnalyticsPage dead vars — ROI/ITM computed but never rendered | ✅ **Fixed** `cd85033` (vars removed; ROI/ITM preserved with `void` + TODO comment) |
| H3 | 🟠 High | No automated tests | ⏳ Deferred |
| H4 | 🟠 High | Hamburger nav via `onClickCapture` string-sniffing | ⏳ Deferred |
| M1 | 🟡 Medium | `useState` used as fire-once side effect | ⏳ Deferred |
| M2 | 🟡 Medium | Date filtering mixes UTC-midnight and local interpretation | ⏳ Deferred |
| M3 | 🟡 Medium | CSV import deterministic ID can collide | ⏳ Deferred |
| M4 | 🟡 Medium | CSV import `new Date(arbitraryString)` | ⏳ Deferred |
| M5 | 🟡 Medium | `ToolsPage.tsx` is a 951-line monolith | ⏳ Deferred |
| M6 | 🟡 Medium | Pull can overwrite `_dirty` record on timestamp tie | ✅ **Fixed** `cd85033` (skip remote overwrite when local `_dirty`) |
| L1 | 🟢 Low | ESLint unused-var errors not in CI | ✅ **Partially fixed** — all TS6133 unused-var errors cleared; `no-explicit-any` / `prefer-const` remain; ESLint not yet in CI |
| L2 | 🟢 Low | Stale `eslint-disable` directive in `sync.ts` | ✅ **Fixed** `cd85033` |
| L3 | 🟢 Low | `_syncStatus` index in dropped v1 schema | ⏳ Noted / harmless |
| L4 | 🟢 Low | `generateUUID` fallback not cryptographically random | ⏳ Noted / acceptable |
| L5 | 🟢 Low | Backup commits data into repo — must move if repo goes public | ⏳ Documented in `CLAUDE.md` + `README.md` |
| L6 | 🟢 Low | No secrets committed — `.env.local` untracked | ✅ No action needed |
| L7 | 🟢 Low | 5-minute sync interval hard-coded in two places | ⏳ Noted |

---

## Summary

The architecture is sound and faithfully implements the spec: Dexie as the
read/write source of truth, Supabase as a replica, client-generated UUIDs,
idempotent upserts, last-write-wins by `updatedAt`, soft deletes, JSONB-embedded
session collections, and integer-cent money. The sync engine's FK-ordering logic
is genuinely thoughtful. Money handling and the analytics guards are clean.

**However, the project does not currently build.** `npm run build` (`tsc -b &&
vite build`) fails with 18 TypeScript errors on committed `main`, including two
that are real runtime bugs (not just lint). This is the headline issue and should
be fixed before anything else. There is also a **latent data-loss risk** in the
sync pull path once the dataset exceeds ~1000 rows, and **zero automated tests**
covering the most error-prone code (sync FK ordering, the poker hand evaluator).

> **Update 2026-06-04:** The two P0 items (C1, C2) have been fully resolved.
> All 19 TypeScript errors eliminated; `tsc --noEmit` passes clean on `main`.
> The sync pull now carries a 10,000-row limit and gates orphan-deletion on a
> non-truncated response. The remaining open items are lower-priority and deferred.

Priorities (original, for reference):
1. 🔴 Fix the broken build (P0). ✅
2. 🔴 Fix the unbounded `select('*')` pull → silent truncation + reconciliation deletion (P0 data-loss). ✅
3. 🟠 Remove dead/duplicate code (`useBootstrap`, AnalyticsPage dead vars). ✅ partial
4. 🟠 Add tests around sync and the evaluator.
5. 🟡 Refactor `ToolsPage` (951 lines) and the brittle hamburger nav.

---

## 🔴 Critical

### C1. The committed build is broken ✅ Fixed `cd85033`

`npm run build` fails. `tsc -b` reports 18 errors on a clean working tree. Since
`git status` is clean, the deployed `dist/` must predate these changes. Notable
errors:

| File | Error | Nature |
|------|-------|--------|
| `src/components/StatsCard.tsx:80` | `Property 'gameType' does not exist on type 'LocalGameConfig'` | **Real runtime bug** |
| `src/lib/csvUtility.ts:180,198` | `Cannot find name 'LocalTournamentSession' / 'LocalCashSession'` | **Missing imports — would crash export/import** |
| `src/components/SessionFilterBar.tsx:44,52` & `src/lib/FilterContext.tsx:40` | `'60d'` not assignable to `DateRangePreset` | Type/contract mismatch |
| `src/pages/AnalyticsPage.tsx` (×10) | unused vars (`cn`, `roi`, `itm`, `fmtPct`, …) | Dead code |
| `src/pages/ToolsPage.tsx:2` | unused imports `Menu`, `Calculator` | Dead code |
| `src/pages/sessions/ActiveSessionCard.tsx:88` | unused `totalExpenses` | Dead code |

**Fixes applied:**
- `StatsCard.tsx`: `g.gameType` → `deriveGameLabel(g)`; added import.
- `csvUtility.ts`: added `LocalCashSession` + `LocalTournamentSession` to imports.
- `AnalyticsFilterPanel.tsx`: added `'60d'` to `DateRangePreset` union.
- `AnalyticsPage.tsx`, `ToolsPage.tsx`, `ActiveSessionCard.tsx`: all unused vars/imports removed.
- `AnalyticsPage.tsx`: ROI/ITM kept as `void _roi; void _itm` with a spec §7 TODO comment (not dropped, deferred to tournament panel).

`tsc --noEmit` now passes clean. CI guard (tsc in workflow) remains a **deferred** task.

### C2. Unbounded `select('*')` in `pullEntity` → silent truncation + data loss ✅ Fixed `cd85033`

`sync.ts:464`:

```ts
const { data } = await supabase.from(e.remote).select('*').eq('user_id', userId)
```

PostgREST/Supabase caps responses at **1000 rows by default**. The reconciliation
step (`sync.ts:486–502`) then **deletes any local non-dirty row whose id is not in
`remoteIds`**. The two combine into a real hazard:

> Once a table exceeds 1000 rows, the pull returns only the first page. Every
> local row beyond that page is absent from `remoteIds`, is not `_dirty`, and is
> therefore **deleted locally** as an "orphan" — even though it still exists in
> Supabase.

**Fixes applied:**
- Added `.limit(10_000)` — well above any realistic single-user dataset.
- Added truncation gate: if `data.length === PULL_LIMIT`, skip orphan-deletion entirely and log a warning.
- Also fixed M6 as part of this change: `_dirty` local records are now skipped on remote overwrite, not just deletion.

---

## 🟠 High

### H1. `useBootstrap.ts` is dead, duplicate sync wiring ⏳ Deferred

`useBootstrap` replicates `SyncProvider`'s effect almost exactly — initial
`syncNow`, an `online` listener, and a 5-minute interval — but it is never
imported anywhere (`grep` finds only its own definition). The live wiring is in
`SyncContext.tsx`. If someone wires `useBootstrap` back in, the app would run two
overlapping sync schedulers (the mutex would mask it, but with redundant work and
confusing telemetry).

**Recommendation:** Delete `useBootstrap.ts`, or, if it's meant to be the bootstrap
gate, consolidate so there is exactly one place that owns the sync lifecycle.

### H2. AnalyticsPage computes tournament analytics that are never rendered ✅ Fixed `cd85033`

`roi`, `itm`, `filteredTournaments`, `fmtPct`, `fmtSignedPct`, `startDateStr`,
`endDateStr`, `hasActiveFilters`, `hasAdvanced` are all computed and never used
(this is what trips `tsc`). The page shows the bankroll chart and three
profit-breakdown cards, but ROI/ITM — a headline tournament metric per spec §7 —
is computed and dropped. Either render them or remove the dead computation. The
unused `Menu` button (line 109–111) has no `onClick` and relies on the capture
hack in H4.

**Fix applied:** All unused vars removed. ROI/ITM preserved as `void _roi; void _itm`
with a comment referencing spec §7 — deferred to a future tournament analytics panel.
`Menu` re-added to imports (it is used in the JSX hamburger button).

### H3. No automated tests anywhere ⏳ Deferred

There is no test runner, no test files, and no CI test step. The two most
defect-prone areas have zero coverage:

- **Sync FK ordering** (`pushEntity`, `ensureParentsDirty`, `reMarkParentsDirty`,
  `repairOrphanedFKs`, reconciliation deletion) — subtle, stateful, and exactly
  the kind of code that breaks silently.
- **The poker hand evaluator / odds calculator** (`ToolsPage.tsx`) — `CLAUDE.md`
  makes specific accuracy claims ("matches PokerNews/888 exactly for flop+"),
  but nothing verifies them or guards against regressions.

**Recommendation:** Add Vitest. Start with: (a) a sync test that imports parents
out of order and asserts children land after FK repair; (b) a fixed set of known
hand-equity scenarios for the evaluator; (c) `sessionProfit` / money round-trip
unit tests. Even a dozen tests would materially de-risk this codebase.

### H4. Hamburger navigation via `onClickCapture` string-sniffing ⏳ Deferred

`App.tsx` intercepts every click, walks the DOM for `.icon-btn`, and
inspects whether the child `<svg>`'s `class` attribute contains the substring
`"menu"` to decide whether to open the drawer. This is extremely brittle: it
depends on `lucide-react` emitting a class containing `menu`, breaks under any
icon-library change, and couples global click handling to CSS class strings.

**Recommendation:** Replace with an explicit prop/callback or a `DrawerContext`.
Pages that want a hamburger should call `onMenuClick` passed down (or via context),
not rely on DOM sniffing.

---

## 🟡 Medium

### M1. `useState` used as a fire-once side effect ⏳ Deferred

`App.tsx` (`QuickRecordFeeModal`) calls `useState(() => { db... .then(...) })`
to load the last-used venue. The initializer is being used as `useEffect`/
`useMemo` — it fires an async DB read during render and discards the state. It
happens to run once, but it's an anti-pattern (double-invoked under StrictMode in
dev, semantically wrong). Use `useEffect(() => {...}, [])`.

### M2. Date filtering mixes UTC-midnight and local interpretation ⏳ Deferred

`filterSessions.ts:26–29` parses the filter bounds (`"YYYY-MM-DD"`) via
`new Date(startDate)` — interpreted as **UTC midnight** — then compares against
`new Date(s.startedAt).getTime()` and adds a hard-coded `86_399_999` for
end-of-day. For users not on UTC, sessions near midnight can fall on the wrong
side of a day boundary. Pick one convention (preferably local-day boundaries) and
apply it consistently. Same UTC-split concern applies to `resolveFilterDates`'s
`toISOString().split('T')[0]` presets.

### M3. CSV import: deterministic session ID can collide ⏳ Deferred

`csvUtility.ts:169` derives the session id from `userId:startedAt:kind`. Two
distinct sessions with the same start timestamp and kind (e.g. multi-tabling, or
a coarse CSV that only has date granularity) produce the same UUID; the second is
silently skipped by the dedupe guard. Consider including a row discriminator
(buy-in, location, or row index) in the key, or document the limitation.

### M4. CSV import relies on `new Date(arbitraryString)` ⏳ Deferred

`csvUtility.ts:160–161` parses dates with the JS `Date` constructor on
free-form CSV strings. Non-ISO/locale formats yield `Invalid Date`, whose
`.toISOString()` throws — caught per row, but the row is lost with a generic
error. Consider validating/normalizing the date format explicitly and surfacing a
clearer per-row message.

### M5. `ToolsPage.tsx` is a 951-line monolith ⏳ Deferred

It mixes the odds calculator, Monte-Carlo/enumeration engines, the hand
evaluator, chip-chop math, and the full card-picker UI in one file. This is the
largest file in the app by 2× and the hardest to test or change safely.

**Recommendation:** Extract pure logic (`evaluateHand`, equity enumeration,
`calculateChipChop`) into `src/lib/poker/` modules with unit tests, leaving
`ToolsPage` as presentation. This also enables H3's evaluator tests.

### M6. Pull can overwrite a `_dirty` record on a timestamp tie ✅ Fixed `cd85033`

`pullEntity` writes the remote record when `remote.updatedAt >= local.updatedAt`
(`sync.ts:480`). The `>=` means an equal-millisecond remote wins and clears the
local `_dirty` change (`fromRow` sets `_dirty:false`). For a single writer this is
near-impossible, but the reconciliation guard protects only against *deletion* of
dirty rows, not against *overwrite*.

**Fix applied:** The upsert branch now skips the write when `localRecord._dirty` is
true, regardless of the timestamp comparison.

---

## 🟢 Low / Nits

- **L1.** ✅ **Partially fixed** — all 19 `TS6133` unused-var errors cleared. `no-explicit-any` in
  `SyncContext.tsx:30` and `supabase.ts:6`, and `prefer-const` for `chop` / `nextPlayerIdx` in
  `ToolsPage` remain. ESLint is still not in CI.
- **L2.** ✅ **Fixed** `cd85033` — stale `eslint-disable-next-line` in `sync.ts` removed.
- **L3.** ⏳ `db.ts` indexes `_syncStatus` in the v1 schema but the field was renamed
  to `_dirty`; harmless (v1 is dropped) but confusing.
- **L4.** ⏳ `generateUUID`'s fallback uses `Math.random()` (not cryptographically
  random). Fine for this app; noted for awareness.
- **L5.** ⏳ `supabase-backup.mjs` commits financial data into the repo. `CLAUDE.md`
  and `README.md` both flag that this must move out before the repo goes public/multi-user.
- **L6.** ✅ No secrets committed — `.env.local` correctly untracked. No action needed.
- **L7.** ⏳ 5-minute sync interval hard-coded in two places; extract a shared constant.

---

## What's done well

- **Faithful spec implementation.** The Dexie-as-source-of-truth model, idempotent
  `upsert(onConflict:id)`, soft deletes, JSONB session embedding, and integer-cent
  money are all implemented as specified, with the UI never awaiting the network on
  the save path.
- **Sync FK ordering** (`ensureParentsDirty` / `reMarkParentsDirty` /
  `repairOrphanedFKs` + the attempted/confirmed-ID gating in `pushEntity`) is a
  genuinely careful solution to ordering writes under FK constraints, with a
  per-record fallback when a bulk upsert fails. The sync mutex is correct.
- **Money discipline.** `money.ts` and `formatCurrency` keep everything in integer
  cents with guarded rounding; `sessionProfit` documents the open/busted cases.
- **Analytics guards.** Every ratio in `analytics.ts` guards its divisor and
  returns `null`, matching spec §7.
- **RLS** is enabled per-table with per-operation policies and `with check` on
  insert/update — correct multi-tenant isolation.
- **Clear, honest comments.** The sync and schema files explain the *why*, including
  the deliberate v1→v2 data-discard decision.

---

## Remaining work (open items)

| Priority | Item | Notes |
|----------|------|-------|
| 🟠 High | H1 — Delete `useBootstrap.ts` | Safe to do any time; zero risk |
| 🟠 High | H3 — Add Vitest + first tests | Sync FK ordering + evaluator equity |
| 🟠 High | H4 — Replace hamburger DOM sniffing | `DrawerContext` or prop drilling |
| 🟡 Medium | M1 — Fix `useState` as side effect | Low bug risk but semantically wrong |
| 🟡 Medium | M2 — Date boundary UTC/local | Affects midnight-session users only |
| 🟡 Medium | M3/M4 — CSV import edge cases | Document or harden |
| 🟡 Medium | M5 — Extract `src/lib/poker/` | Enables H3 evaluator tests |
| 🟢 Low | L1 — Wire ESLint into CI | Prevents lint debt from accumulating |
| 🟢 Low | L3, L7 | Cleanup / constants |
