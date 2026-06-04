# Poker Bankroll Minder — Code Review

_Date: 2026-06-03 · Reviewer: Claude (Opus 4.8) · Branch: `main` @ `7fe8399`_

## Scope

Full review of the application in `app/` (~7,800 lines TS/TSX), the Supabase
schema (`supabase/migrations/`), the backup script, and CI. Focus: correctness,
the offline-first sync engine, data integrity, and maintainability. Reviewed
against the architecture in `CLAUDE.md` / `spec.md`.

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

Priorities:
1. 🔴 Fix the broken build (P0).
2. 🔴 Fix the unbounded `select('*')` pull → silent truncation + reconciliation deletion (P0 data-loss).
3. 🟠 Remove dead/duplicate code (`useBootstrap`, AnalyticsPage dead vars).
4. 🟠 Add tests around sync and the evaluator.
5. 🟡 Refactor `ToolsPage` (951 lines) and the brittle hamburger nav.

---

## 🔴 Critical

### C1. The committed build is broken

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

The two that matter most:

- **`StatsCard.tsx:80`** references `g.gameType`, which does not exist on
  `GameConfig` (the field is `gameFamily`, and the label helper is
  `deriveGameLabel`). Even ignoring the type error, the filter chip renders
  `undefined $1/$2` at runtime. Should be `deriveGameLabel(g)`.

- **`csvUtility.ts`** uses `LocalTournamentSession` and `LocalCashSession` but
  only imports `LocalVenue` and `LocalGameConfig` from `./db`. The native CSV
  import path would throw `ReferenceError` at runtime. Add them to the import.

**Recommendation:** Fix the two real bugs, delete the dead vars, add `'60d'` to
the `DateRangePreset` union (or stop using it), and wire `npm run build` (or at
least `tsc --noEmit`) into CI so this cannot recur. Right now nothing guards the
build.

### C2. Unbounded `select('*')` in `pullEntity` → silent truncation + data loss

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

The StatsCard example comment shows "530 sessions"; a CSV import of historical
data realistically pushes a single user toward this ceiling. The backup script
already accounts for this (`limit=10000` in `supabase-backup.mjs:35`), but the
app's sync does not.

**Recommendation:** Page the pull with `.range(from, to)` in a loop until a short
page is returned, or set an explicit high limit and assert the returned count is
below it. Until fixed, the reconciliation-delete makes this worse than a plain
truncation. Consider gating the orphan-deletion on a "full page count received"
sanity check as defense-in-depth.

---

## 🟠 High

### H1. `useBootstrap.ts` is dead, duplicate sync wiring

`useBootstrap` replicates `SyncProvider`'s effect almost exactly — initial
`syncNow`, an `online` listener, and a 5-minute interval — but it is never
imported anywhere (`grep` finds only its own definition). The live wiring is in
`SyncContext.tsx`. If someone wires `useBootstrap` back in, the app would run two
overlapping sync schedulers (the mutex would mask it, but with redundant work and
confusing telemetry).

**Recommendation:** Delete `useBootstrap.ts`, or, if it's meant to be the bootstrap
gate, consolidate so there is exactly one place that owns the sync lifecycle.

### H2. AnalyticsPage computes tournament analytics that are never rendered

`roi`, `itm`, `filteredTournaments`, `fmtPct`, `fmtSignedPct`, `startDateStr`,
`endDateStr`, `hasActiveFilters`, `hasAdvanced` are all computed and never used
(this is what trips `tsc`). The page shows the bankroll chart and three
profit-breakdown cards, but ROI/ITM — a headline tournament metric per spec §7 —
is computed and dropped. Either render them or remove the dead computation. The
unused `Menu` button (line 109–111) has no `onClick` and relies on the capture
hack in H4.

### H3. No automated tests anywhere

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

### H4. Hamburger navigation via `onClickCapture` string-sniffing

`App.tsx:233–241` intercepts every click, walks the DOM for `.icon-btn`, and
inspects whether the child `<svg>`'s `class` attribute contains the substring
`"menu"` to decide whether to open the drawer. This is extremely brittle: it
depends on `lucide-react` emitting a class containing `menu`, breaks under any
icon-library change, and couples global click handling to CSS class strings.

**Recommendation:** Replace with an explicit prop/callback. Pages that want a
hamburger should call an `onMenuClick` passed down (or via context), not rely on
DOM sniffing. The `Menu` button in `AnalyticsPage` should get a real handler.

---

## 🟡 Medium

### M1. `useState` used as a fire-once side effect

`App.tsx:39` (`QuickRecordFeeModal`) calls `useState(() => { db... .then(...) })`
to load the last-used venue. The initializer is being used as `useEffect`/
`useMemo` — it fires an async DB read during render and discards the state. It
happens to run once, but it's an anti-pattern (double-invoked under StrictMode in
dev, semantically wrong). Use `useEffect(() => {...}, [])`.

### M2. Date filtering mixes UTC-midnight and local interpretation

`filterSessions.ts:26–29` parses the filter bounds (`"YYYY-MM-DD"`) via
`new Date(startDate)` — interpreted as **UTC midnight** — then compares against
`new Date(s.startedAt).getTime()` and adds a hard-coded `86_399_999` for
end-of-day. For users not on UTC, sessions near midnight can fall on the wrong
side of a day boundary. Pick one convention (preferably local-day boundaries) and
apply it consistently. Same UTC-split concern applies to `resolveFilterDates`'s
`toISOString().split('T')[0]` presets.

### M3. CSV import: deterministic session ID can collide

`csvUtility.ts:169` derives the session id from `userId:startedAt:kind`. Two
distinct sessions with the same start timestamp and kind (e.g. multi-tabling, or
a coarse CSV that only has date granularity) produce the same UUID; the second is
silently skipped by the dedupe guard. Consider including a row discriminator
(buy-in, location, or row index) in the key, or document the limitation.

### M4. CSV import relies on `new Date(arbitraryString)`

`csvUtility.ts:160–161` parses dates with the JS `Date` constructor on
free-form CSV strings. Non-ISO/locale formats yield `Invalid Date`, whose
`.toISOString()` throws — caught per row, but the row is lost with a generic
error. Consider validating/normalizing the date format explicitly and surfacing a
clearer per-row message.

### M5. `ToolsPage.tsx` is a 951-line monolith

It mixes the odds calculator, Monte-Carlo/enumeration engines, the hand
evaluator, chip-chop math, and the full card-picker UI in one file. This is the
largest file in the app by 2× and the hardest to test or change safely.

**Recommendation:** Extract pure logic (`evaluateHand`, equity enumeration,
`calculateChipChop`) into `src/lib/poker/` modules with unit tests, leaving
`ToolsPage` as presentation. This also enables H3's evaluator tests.

### M6. Pull can overwrite a `_dirty` record on a timestamp tie

`pullEntity` writes the remote record when `remote.updatedAt >= local.updatedAt`
(`sync.ts:480`). The `>=` means an equal-millisecond remote wins and clears the
local `_dirty` change (`fromRow` sets `_dirty:false`). For a single writer this is
near-impossible, but the reconciliation guard protects only against *deletion* of
dirty rows, not against *overwrite*. Low severity given the single-user model;
worth a comment or a `_dirty`-skip in the upsert branch for robustness.

---

## 🟢 Low / Nits

- **L1.** `eslint` reports 18 errors (mostly the same unused vars) plus
  `no-explicit-any` in `SyncContext.tsx:30` and `supabase.ts:6`, and `prefer-const`
  for `chop` (`ToolsPage:206`) and `nextPlayerIdx` (`ToolsPage:399`). Lint is not
  in CI either.
- **L2.** `sync.ts:490` has an `eslint-disable` directive that lint flags as
  unused — remove it.
- **L3.** `db.ts` indexes `_syncStatus` in the v1 schema but the field was renamed
  to `_dirty`; harmless (v1 is dropped) but confusing. The comment at v2 correctly
  notes `_dirty`/`deletedAt` are intentionally unindexed.
- **L4.** `generateUUID`'s fallback uses `Math.random()` (not cryptographically
  random). Fine for this app, but note it is not a true v4 in old environments.
  `generateDeterministicUUID` is a custom FNV-style hash — adequate for idempotent
  import keys, but it is not RFC-4122 namespacing (UUIDv5); just don't rely on it
  matching any external UUIDv5.
- **L5.** `supabase-backup.mjs` commits financial data into the repo. `CLAUDE.md`
  already flags that this must move out before the repo goes public/multi-user —
  good that it's documented; keep it visible.
- **L6.** `env-config.js` (tracked) is a safe empty placeholder, and `.env.local`
  is correctly untracked — no secrets are committed. 👍
- **L7.** Both `useBootstrap` and `SyncContext` hard-code the 5-minute interval as
  a literal; extract a constant if kept.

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

## Suggested order of work

1. **Fix the build (C1).** Two real bugs + dead vars + the `60d` type. Add
   `tsc --noEmit` and `eslint` to CI.
2. **Fix the pull pagination (C2).** Page `select('*')`; gate orphan-deletion on a
   complete fetch.
3. **Delete dead code (H1, H2, L1–L3).**
4. **Add Vitest + first tests (H3)** around sync FK ordering and the evaluator.
5. **Refactor `ToolsPage` (M5)** to extract testable poker logic.
6. **Replace the hamburger DOM-sniffing nav (H4)** and the `useState` side effect (M1).
7. Address the date-boundary (M2) and CSV (M3, M4) edge cases.

---

_No code was modified during this review._
