# Poker Bankroll Minder: product and engineering review

Reviewed revision `d358fd1`. **Make the ledger trustworthy before adding more charts.** A player should be able to reopen the app without reception, correct a buy-in without guessing what was saved, and tell whether another device has the result.

| Order | Outcome | Evidence | Effort |
|---|---|---|---|
| 1 | Reopen the installed app offline | Blank screen reproduced | M |
| 2 | Make Save and Cancel mean what they say | Wrong result and persisted cancellation reproduced | M |
| 3 | Report whether sync actually succeeded | False success reproduced | S-M |
| 4 | Prevent stale writes and incomplete pulls from changing history | Code paths; production limits unknown | L |
| 5 | Keep exports, recovery and deletion safe | Code paths; no destructive tests | S containment, L restore |
| 6-8 | Make live entry obvious, accessible and accurate | Mobile walkthrough and date test | S-M each |
| 9-10 | Surface useful metrics and reduce unnecessary work | Existing calculations and build measurements | S-M each |

S means a localized change; M spans multiple components or a workflow; L requires coordinated persistence, deployment or recovery work. Ship 1-3 first, **disable the production wipe in 5 immediately**, then address 4 before relying on cross-device edits or importing a large history. Do not wait for a full restore feature to fix misleading labels.

## Scope and assumptions

I assume one player using a phone at the table and occasionally reviewing the same ledger on a computer, not a club managing multiple players. The product goal is the 20-second start in [spec sections 8 and 12](spec.md), not engagement or monetization. I assume dates mean the player's local calendar and a session belongs to its start day. Confirm that convention before adding a poker-specific day cutoff. No usage telemetry or user interviews informed the ranking.

I reviewed the app, schema, deployment, CI, tests and product docs. I ran Vite and Chromium at 390 x 844 with the development test user, disposable IndexedDB data and simulated API failures. I also built the production PWA with runtime-only configuration and tested its generated service worker separately. Build passed; lint reported six warnings and no errors. These were targeted checks, not a full Playwright suite, physical iPhone test, production sync test, restore drill or security audit. No real player records were needed. **Reproduced** below means a local observation; **inspection** means a risk or gap inferred from the implementation.

## Fix first: protect the ledger

### 1. Let a returning player start offline

**Reproduced.** With the production build served locally and a test runtime config, the sign-in screen rendered online. I manually registered the generated worker to isolate shell behavior without signing in, waited for it to control the page, disconnected Chromium and reloaded. The worker returned HTML with status 200, but `#root` was empty. The client threw `Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment` before React mounted. This is a startup failure, not evidence that IndexedDB was erased.

[Dockerfile](app/Dockerfile) supplies configuration at runtime via [the entrypoint](app/docker-entrypoint.sh). [Workbox](app/vite.config.ts) excludes `env-config.js` from precaching and uses `NetworkOnly`; [supabase.ts:5-15](app/src/lib/supabase.ts#L5) constructs a mandatory client on import. The [offline-ready toast](app/src/components/PWAUpdatePrompt.tsx) therefore promises more than a cached shell guarantees.

**Change:** Decouple local startup from remote client initialization. Retain a validated last-known public project configuration for the same installation, refresh it online, and stop sync if the project identity changes. Preserve the signed-in user's local context without granting a new user offline access. With no prior setup, render an actionable first-use screen, never an empty root. Don't cache arbitrary executable configuration indefinitely. Keep the existing opt-in update prompt.

**Accept when:** After one online setup, close the installed app, enable airplane mode, reopen, start a session, add a tip, close it and reopen again. The result must survive and sync once on reconnect. Repeat with a session due for refresh and with Supabase unavailable but the web host reachable. Test the deployment build, not just `vite dev`, which disables the worker.

### 2. Edit a finished session as one draft

**Reproduced.** I opened a two-hour cash session with $200 in and $250 out, then added a $100 buy-in. The list behind the sheet showed **-$50**; the editor still showed **+$50** and $200 invested. Cancel left both buy-ins in Dexie. A player could re-enter the apparently missing rebuy and double-count it.

[SessionsPage:18-20, 76-87](app/src/pages/SessionsPage.tsx#L18) retains the selected object, while [EditSessionSheet:35-150](app/src/pages/sessions/EditSessionSheet.tsx#L35) derives totals from that snapshot, immediately persists some edits and defers others. The separate time editor accepts reversed times, unlike [Played entry](app/src/pages/sessions/NewPlayedSessionSheet.tsx#L49). Tournament entries are read-only in the editor, making an incorrect rebuy hard to repair.

**Change:** Draft the whole session locally, recalculate totals from the draft, and commit one validated dirty record on Save. Cancel, backdrop and close should discard the same changes. Let players correct tournament entries while preserving an initial entry. Share amount/time validation across active, played and edited records; allow a zero payout, not a negative duration. If the stored version changed while editing, offer to reload rather than silently replacing it.

**Accept when:** The example previews -$50 immediately. Cancel restores +$50 even after reload; Save gives -$50 and -$25/hr everywhere. Repeat with a tournament add-on, an expense removal and an invalid end time. Keep instant live tips outside this draft flow.

### 3. Distinguish "saved here" from "synced"

**Reproduced.** I returned HTTP 400 for every replica request while Chromium remained online. More > Account still showed `Synced` with a fresh time. A player switching from phone to desktop could trust stale results. A reachable network is not a reachable database.

[sync.ts:424-447, 474-477, 560-586](app/src/lib/sync.ts#L424) logs some failures and returns normally, skips overlapping cycles, and sends debounced pushes separately. [SyncContext:26-48](app/src/lib/SyncContext.tsx#L26) treats resolution as success; the pending count is sampled, not live. [AccountTab](app/src/pages/settings/AccountTab.tsx) displays that state.

**Change:** Return a structured result for completed, partial, offline and skipped cycles. Advance the last successful timestamp only after all required work succeeds. Use one scheduler for manual, automatic and debounced work; coalesce a write during sync into a follow-up. Observe the current user's pending count in Dexie. Show a quiet `Saved on this device · 1 pending` near the live card when needed, with retry details in Account. Never block entry on the replica.

**Accept when:** Test a rejected row, failed pull with no dirty rows, offline save and an edit during sync. No failure advances the success time; a successful retry clears pending status without duplicate records.

### 4. Make reconciliation safe under delayed writes and capped responses

Three separate failure modes deserve independent regression tests:

- **Stale device wins by arrival order (inspection).** [sync.ts:423-436, 560-569](app/src/lib/sync.ts#L423) pushes before pulling. The upsert has no timestamp condition and [the schema](supabase/migrations/001_initial_schema.sql) supplies no newer-only update rule. An older offline edit can replace a newer close before the client compares dates. Enforce the existing whole-record `updatedAt` rule atomically on the server, return the winner and reconcile before marking a change clean. Test an older open record arriving after a newer close, including a soft delete. Keep UUIDs and whole-session JSON; no merge engine needed.
- **A partial page can look like deletions (inspection).** [pullEntity:460-524](app/src/lib/sync.ts#L460) requests 10,000 rows and only detects truncation at exactly that length. A lower server cap could return 1,000 of 1,001 and turn the omitted, clean local record into an orphan. This removes the local copy, not the server row. Fetch ordered pages, verify completeness against a count or consistent snapshot, and skip cleanup on uncertainty. Recheck ownership and dirty state inside the final Dexie transaction. Test a capped page, a failed second page, a genuine remote deletion and a concurrent local edit.
- **Overlapping local edits can lose one change (reproduced at the data layer).** Two concurrent `addExpense` calls for $1 and $2 left only $2 in my fixture. [useSessions.ts:79-96, 154-204](app/src/hooks/useSessions.ts#L79) reads and replaces the row in separate operations. Buttons guard some taps; this was not a double-tap UI test. Wrap read/modify/write in a single Dexie transaction, schedule sync after commit, and apply the same protection to open-session checks and insertions. Both tips should survive; simultaneous starts should produce one live session under the current rule.

### 5. Separate session export, full recovery and reset

**Inspection.** More calls this [Backup & restore](app/src/pages/MorePage.tsx#L30). [BackupTab:80-129](app/src/pages/settings/BackupTab.tsx#L80) reports a full JSON backup, yet [the exporter](app/src/lib/csvUtility.ts#L359) omits financial transactions and venue groups, and the only import is legacy CSV. A player following the [README](README.md#backup) cannot restore the fee ledger from that download.

**Contain now:**

- Label the current files `Session export` and state what can be imported. Scope both exporters to the signed-in user. They currently read whole tables in a [shared local database](app/src/lib/db.ts#L35); account switching on the same browser could mix private histories. Scope dirty scans and saved preferences too. Verify two synthetic profiles remain separate.
- Remove `Wipe Everything` from normal builds. The handler clears all five local stores before remote success, including unsynced changes and other local profiles, and ignores two remote deletion results. Typed confirmation cannot make that sequence reversible. Keep development reset separate from user-facing soft deletion.
- Move [the development reset SQL](supabase/migrations/000_drop_all.sql) out of the migration path after checking deployed migration history. The README suggests applying migrations; this file contains cascading drops. Document a non-destructive upgrade path and test against a populated disposable database. Do not run the reset to validate it.

**Recovery milestone:** Add a separate versioned JSON round trip covering all five stores, stable IDs, archived references and nested entries. Preview counts, ownership, conflicts and exclusions before an atomic local import. Keep the legacy importer unchanged. Restore twice into a disposable profile and compare cents, session counts, fee totals and references. Define deletion handling explicitly so a restore cannot silently resurrect deleted history.

Update the recovery instructions in [README](README.md#backup) and [AGENTS.md](AGENTS.md): the [verified external workflow](https://github.com/tonyperkins/homelab/actions/runs/49184925588) now uses daily GitHub Actions artifacts with an effective 90-day retention, not weekly commits. Document how to retrieve and validate one. A replica snapshot cannot recover a session that never left the phone.

## Next: reduce mistakes at the table

### 6. Complete the first-session and return-to-table flows

**Reproduced at 390 x 844.** With no reference data, Active told me to add a venue and game in Settings and disabled Start. The current navigation uses More. With synthetic reference data, starting $200 from Home returned me to a zero-session chart. Sessions showed the live card and `No sessions found. Log a session to get started.` simultaneously. The Note action simply closed the menu.

- [Active](app/src/pages/sessions/NewSessionSheet.tsx#L100) and [Played](app/src/pages/sessions/NewPlayedSessionSheet.tsx#L87): offer `Create venue` and `Create game` in place, returning to the populated draft. Reuse existing forms rather than stacking sheets. Save last-used choices only after the write succeeds, not before line 88 of Active.
- [App.tsx:167-193](app/src/App.tsx#L167) and [SessionsPage:56-68](app/src/pages/SessionsPage.tsx#L56): on successful start, navigate to the live card; on cancellation, stay put. Provide a compact `Resume live session` on Home. Say `No finished sessions yet` when one is live. Do not count live play in P/L.
- [AddSessionFAB](app/src/pages/sessions/AddSessionFAB.tsx): hide Note until it works, or attach a timestamped note to the active session. Preserve existing notes on close. Avoid a new standalone notes system unless players need it.

**Check:** Time a returning player's start against the 20-second goal, including reaching Quick Tip. Test first use, canceled setup and a second start with a session already open. Align [spec section 8.4](spec.md) with the current one-live-session rule rather than adding concurrency incidentally.

### 7. Use local poker dates consistently

**Reproduced with the filter utility in `America/Chicago`.** A custom December 12, 2026 filter given two sessions starting at 8 PM local on December 11 and 12 selected **only December 11**. Evening play can therefore change the wrong day's profit. [filterSessions.ts:24-28](app/src/lib/filterSessions.ts#L24) interprets date-only strings as UTC and adds a fixed day; [StatsCard](app/src/components/StatsCard.tsx#L45) also formats date-only values through UTC parsing. [Quick fee entry](app/src/App.tsx#L31) defaults to the UTC date.

**Change:** Use one calendar utility for preset generation, labels, fee defaults and filtering. Compare local midnight through the next local midnight, end exclusive, retaining UTC instants for storage. Define `7d` as today plus six prior calendar dates if inclusive; [the current preset](app/src/pages/analytics/AnalyticsFilterPanel.tsx#L33) subtracts seven and includes both endpoints. Consolidate the duplicate 60-day logic in [SessionFilterBar](app/src/components/SessionFilterBar.tsx#L50) and [FilterContext](app/src/lib/FilterContext.tsx#L39).

**Check:** Run the evening example, midnight crossings, both daylight-saving transitions and month-end. Home, Sessions, Analytics detail and the chip must agree.

### 8. Make the primary actions usable without precision tapping

**Reproduced:** Chromium's accessibility tree showed seven unnamed buttons with the speed dial open. [BottomNav](app/src/components/BottomNav.tsx#L43) has an icon-only plus; [AddSessionFAB](app/src/pages/sessions/AddSessionFAB.tsx#L32) puts text beside rather than inside buttons. Players also cannot tap the visible labels to activate the actions. [SessionListItem](app/src/pages/sessions/SessionListItem.tsx#L41) uses a clickable container; [index.html](app/index.html#L12) requests disabled zoom.

**Change:** Make each label and icon one named button, expose the expanded state, enable pinch zoom and give the 36px center control a roughly 44px hit area. Use native keyboard-operable session rows. Start with Active and Edit for a shared, labelled dialog that contains focus, supports Escape and returns focus to the opener. Verify with keyboard only, phone screen reader and enlarged text; ensure the keyboard does not cover Save. No browser-history workaround is needed.

## Smaller product and performance improvements

### 9. Make the same history tell the same story

**Inspection.** [Home](app/src/pages/AnalyticsPage.tsx#L29) uses active venues, [Sessions](app/src/pages/SessionsPage.tsx#L25) uses active venues and games, while [detail](app/src/pages/AnalyticsDetailPage.tsx#L25) uses archive-inclusive lookups. Archiving can turn a known venue into `Unknown venue` or a dash, or drop a matching session under a stakes filter. Use archive-inclusive maps for history and existing selections, active-only options for new entries. Verify the same archived session keeps its name and contribution across all three views.

Then give More > Analytics a reason to exist beyond repeated breakdowns. [analytics.ts](app/src/lib/analytics.ts#L36) already implements cash BB/hr, tournament ROI, ITM and expenses. [Detail:44-46](app/src/pages/AnalyticsDetailPage.tsx#L44) computes ROI and ITM but discards them. Show the applicable metrics with qualifying sample counts and a dash for undefined ratios. Keep the existing uncluttered Home card. Label the filtered zero-based curve `Cumulative poker P/L`, not an absolute bankroll. Show expenses separately; do not silently subtract club purchases or double-count tips paid from the stack.

**Check:** A $60 win over two hours at 1/2/5 is 15 BB/hr, not 6. Two $100 tournaments paying $0 and $300 give 50% ROI and 50% ITM. Neither affects cash BB/hr.

### 10. Reduce repeat work before changing the architecture

**Measured:** The production entry chunk was 1,000.36 kB minified (285.85 kB gzip). This is not a measured failure of the one-second mobile goal. **Inspection:** Sessions subscribes to four whole-history reads through [cash](app/src/hooks/useSessions.ts#L33) and [tournament](app/src/hooks/useTournaments.ts#L6) hooks. [Pull](app/src/lib/sync.ts#L489) individually reads each row and rewrites even equal timestamps, potentially invalidating those subscriptions on every foreground sync.

**Change:** Profile a representative 600-session ledger and a larger imported one. Measure cold start to usable Start, foreground sync writes and list responsiveness. Share one user-scoped session query per screen and derive active/finished subsets. Batch comparisons and avoid rewriting identical records without weakening conflict rules. If startup dominates, defer [Poker Tools](app/src/pages/MorePage.tsx) and chart rendering, keeping their chunks available offline. Verify a no-change sync produces no writes and an offline first visit to Tools still works. Defer virtualization and incremental sync until measurements justify their complexity.

## How to ship these changes safely

[CI](.github/workflows/ci.yml) runs lint and build. The [screenshot suite](app/e2e/screenshots.spec.ts) saves images but does not assert the saved financial state; it still targets a hamburger drawer. [Playwright's mobile project](app/playwright.config.ts) uses Chromium with an iPhone user agent, not WebKit. A green build would not catch the examples above.

Add the smallest regression check **with each fix**, not a separate test rewrite. Start with the production offline reload, canceled rebuy, rejected sync, capped pull and Chicago date examples. Run against disposable fixtures with remote calls stubbed; assert both displayed results and persisted cents after reload. Keep screenshots as supporting design evidence. Before releasing offline or layout changes, verify an installed PWA on a real phone. Leave the existing Dexie-first model, integer cents, shared filters and quick-tip interaction intact.
