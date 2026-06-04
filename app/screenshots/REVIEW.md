# Screenshot Review — Poker Bankroll Minder

Review of the mobile screenshots in `app/screenshots/`. Grouped into **bugs**
(things that look broken), **UX/layout issues**, and **polish**. Severity tags:
🔴 high · 🟡 medium · ⚪ low.

> **Status:** all actionable items below have been addressed. Each entry carries a
> ✅ **Fixed** note describing the change and the file touched. Items that turned
> out to need no code change are marked ⏸ **No change** with rationale.

---

## 🔴 Bugs

### 1. Bankroll curve X-axis labels are all identical (`01-home-analytics`)
Every tick on the X-axis read **"Jan 24"** (5 identical labels). The sample data
spans Jan 4–6 2024, so the axis formatted every point to the same month-string.

✅ **Fixed** — `AnalyticsPage.tsx`. Added a shared `formatAxisDate` that shows
**month + day** (`Jan 6`) for normal ranges and only falls back to month + year
when the data actually `spansMultipleYears`. The tooltip header now uses a full
`month/day/year` date so it's always unambiguous.

### 2. Y-axis had a duplicate `$1` and looked mis-scaled (`01-home-analytics`)
The Y-axis read `$3, $2, $1, $1, 0` — two `$1` ticks, because cents-to-dollar
ticks were rounded with `toFixed(0)`, collapsing sub-dollar ticks onto the same
label.

✅ **Fixed** — `AnalyticsPage.tsx`. The Y tick formatter now shows cents
(`$0.50`, `$1.50`) for sub-$10 ranges so two nearby ticks can't round to the same
whole dollar. Large ranges still render as `$12` / `$1.2k` as before.

### 3. `$/hr` rate rendered with stray spaces around the decimal (`02-sessions`)
The per-session rate showed as **`$0 . 17/hr`** — the row used `font-mono`, whose
wide punctuation glyph made the period look spaced out.

✅ **Fixed** — `SessionListItem.tsx`. Swapped `font-mono` → `tabular-nums`
(matching the Fees list), which keeps digit alignment without the wide period.
Also added `tabular-nums` to the profit figure for consistent number alignment.

---

## 🟡 UX / Layout

### 4. Naming inconsistency: "Played Session" vs "Played Cash" (`10-fab-menu` vs `12`)
FAB label was "NEW PLAYED SESSION" but the resulting sheet title was "New Played
Cash", and the submit button read "Add Session Log".

✅ **Fixed** — `NewPlayedSessionSheet.tsx`. Title is now **"New Played
{Cash|Tournament} Session"** (parallels the active "New Cash Session" pattern and
the FAB label). Submit button is now **"Log Session"** to parallel "Start
Session".

### 5. Venue names truncated far too early (`17-settings-venues`)
"Hollywood Par…" / "The Bicycle Cas…" were cut off while the static
"Tap to edit · Swipe to archive" hint consumed ~40% of the row.

✅ **Fixed** — `VenuesTab.tsx` + `GameConfigsTab.tsx`. Rows now stack the **name
on its own full-width line** (truncates only when genuinely long) with the hint as
a small muted subtitle beneath it, plus a right-aligned `ChevronRight` affordance.
Applied identically to venues, venue groups, and game configs for consistency.

### 6. Account card text wrapped awkwardly (`19-settings-account`)
"Synced 10:26 AM" broke across two lines and "Sync now" wrapped to "Sync / now".

✅ **Fixed** — `AccountTab.tsx`. The status label now lives in a
`flex-1 min-w-0 truncate` container and the "Sync now" button is
`shrink-0 whitespace-nowrap`, so the timestamp truncates gracefully and the action
never wraps.

### 7. Export buttons wrapped to two lines (`20-settings-backup`)
"Export CSV" / "Export JSON" wrapped ("Export / CSV").

✅ **Fixed** — `BackupTab.tsx`. Export buttons now stack the icon above a
`whitespace-nowrap` label (vertical layout), which fits the narrow two-column grid
cleanly. The full-width Import button keeps its horizontal layout with a
non-wrapping label.

### 8. "Time Purchase" label wrapped in fee rows (`03-fees-transactions`)
The transaction type "Time Purchase" wrapped to two lines while "Membership" fit
on one.

✅ **Fixed** — `TransactionsPage.tsx`. Added `whitespace-nowrap` to the type
label; the venue badge still wraps to the next line when space is tight.

### 9. Native date inputs were clipped (`12-new-session-played`)
Start/End date fields showed "mm/dd/yy" truncated because two `datetime-local`
inputs shared a two-column grid that was too narrow at the app's enlarged base
font.

✅ **Fixed** — `NewPlayedSessionSheet.tsx`. The two date/time fields now stack
full-width (single column), so the native control renders its full value.

---

## ⚪ Polish

### 10. Faint stray `$` glyph in the Fees KPI card (`03-fees-transactions`)
A barely-visible `$` appeared near the top-right of the "Total Fees Spent" card.

⏸ **No change** — there is no corresponding element in the `TransactionsPage`
markup (the total card contains only the label + amount). This appears to be a
compositing/transition artifact in the captured frame rather than a real element.
Flagged for re-verification on the next screenshot run; no code to remove.

### 11. "collapse" affordance was low-contrast (`01-home-analytics`)
The chart collapse control was muted grey and easy to miss.

✅ **Fixed** — `AnalyticsPage.tsx`. Promoted it to a bordered pill
(`bg-white/5 border border-white/10`) with an uppercase label, making the
expand/collapse toggle clearly tappable.

### 12. Buy-in value vs placeholder ambiguity (`11-new-session-active`)
The "Initial Buy-in" showed a muted `200` that read like a placeholder.

⏸ **No change** — this is correct behaviour: `200` is only the placeholder shown
on first-ever use. `NewSessionSheet` already persists the last-used buy-in via
`new_session_prefs` and renders it as a full-strength entered value once set, so
the ambiguity only exists before the user has ever started a session.

---

## ✅ Cross-cutting consistency pass

Beyond the itemized issues, the **Sessions list and Fees list now share one card
style**. The session rows previously used `bg-[#1E1E24]/60` with a
`border-[var(--color-border)]/40` border, which differed from the rest of the app
(StatsCard, chart card, and the Fees rows all use `bg-[#13131A]` +
`border-white/5`). `SessionListItem` was aligned to that canonical surface +
border + `hover:bg-[#18181f]` so the two tabs read as one design system.

The settings list rows (venues / venue groups / game configs) were also unified to
the same name-over-subtitle-with-chevron pattern.

---

## Build / lint

- `npm run build` passes (also fixed a pre-existing `SETTINGS_ITEMS` icon type
  error in `App.tsx` by typing the icon as Lucide's `LucideIcon`, which had been
  blocking compilation).
- No new lint errors introduced in any touched file.
