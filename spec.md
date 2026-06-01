# Poker Bankroll Minder Specification

## Overview

A personal poker bankroll Minder application focused on:

- Fast and consistent session entry
- Accurate bankroll and profit/loss tracking
- Long-term analytics
- Support for both cash games and tournaments
- Flexible stake and game configuration
- Lightweight operational expense tracking

This application is NOT intended to:

- Simulate poker gameplay
- Track hand histories
- Function as a poker engine
- Enforce poker rules
- Perform detailed accounting reconciliation

The primary goal is to create high-quality session-level data suitable for meaningful long-term analytics while keeping data entry friction low.

---

# Core Design Principles

## 1. Optimize for Consistent Data Entry

The most valuable analytics come from consistently logged sessions.

The application should prioritize:

- Minimal friction
- Fast entry
- Flexible notes
- Sensible defaults

Avoid over-modeling rare poker edge cases.

---

## 2. Separate Structural Data from Analytical Data

Examples:

- Game definitions are structural
- Session notes are contextual
- Time purchases are financial transactions
- Session profitability calculations are analytical

The app should avoid conflating these concerns.

---

## 3. Derived Display Values

Human-readable stake labels should be derived from structured data.

Examples:

- `[1, 2]` -> `1/2`
- `[1, 2, 5]` -> `1/2/5`
- `[5, 10, 25]` -> `5/10/25`

The display string should not be the canonical data source.

---

## 4. User-Scoped Data from Day One

All top-level records include a `userId` field and are enforced at the database layer via row-level security.

This ensures:

- A single user today works without any special casing
- Adding multi-user support later requires no data model changes — only auth and billing
- No user can ever access another user's data

---

## 5. Flexible but Not Overengineered

The application should support:

- Standard cash games
- Triple-blind games
- Tournaments with reentries/rebuys/add-ons
- Hourly card rooms
- Traditional raked rooms

The application should NOT attempt to model:

- Exact blind action ordering
- Runtime straddle behavior
- Seat-time balance reconciliation
- Hand-level events

---

# Supported Poker Formats

## Cash Games

Examples:

- 1/2 NLH
- 1/3 NLH
- 1/2/5 PLO
- 5/10/25 NLH
- 5/5 PLO

## Tournaments

Support:

- Initial entry
- Reentry
- Rebuy
- Add-on
- Tournament payout
- Finishing place

---

# Data Model

## Core Enums

```ts
type CurrencyCode =
  | "USD"
  | "EUR"
  | "GBP"


type GameFamily =
  | "holdem"
  | "omaha"
  | "stud"
  | "draw"
  | "mixed"


type BettingStructure =
  | "no_limit"
  | "pot_limit"
  | "fixed_limit"
  | "spread_limit"
  | "cap_limit"


type ExpenseType =
  | "food_drink"
  | "tips"
  | "transportation"
  | "other"
```

---

# Venue Group

```ts
interface VenueGroup {
  id: string

  userId: string

  name: string

  notes?: string

  isArchived: boolean

  createdAt: Date

  updatedAt: Date
}
```

## Notes

A `VenueGroup` represents a brand or chain that operates multiple locations (e.g. "Texas Card House").

Memberships and time purchases that are valid across all locations attach to the `VenueGroup`, not a specific `Venue`.

For standalone venues with no chain affiliation, `venueGroupId` on `Venue` is omitted.

---

# Venue

```ts
interface Venue {
  id: string

  userId: string

  // Optional: links venue to a multi-location brand
  venueGroupId?: string

  name: string

  address?: string

  phone?: string

  // Defaults to USD; hidden from user unless changed
  currency: CurrencyCode

  // Current standard hourly seat charge
  currentHourlyRate?: number

  notes?: string

  isArchived: boolean

  createdAt: Date

  updatedAt: Date
}
```

## Notes

Venues may:

- Charge hourly seat fees
- Charge rake
- Offer discounted time packages
- Require memberships (tracked at VenueGroup level if applicable)

The venue stores general/default information.

Actual financial transactions are tracked separately.

---

# Game Configuration

```ts
interface GameConfig {
  id: string

  userId: string

  // Optional user-defined alias; defaults to derived label (e.g. "1/2 NLH")
  name?: string

  gameFamily: GameFamily

  bettingStructure: BettingStructure

  // Examples:
  // [1, 2]
  // [1, 2, 5]
  // [5, 10, 25]
  stakes: number[]

  isArchived: boolean

  createdAt: Date

  updatedAt: Date
}
```

## Notes

Using an array for stakes supports:

- Standard two-blind games
- Triple-blind games
- Arbitrary multi-blind games

Examples:

```json
[1, 2]
[1, 2, 5]
[5, 10, 25]
```

---

# Session Expenses

```ts
interface SessionExpense {
  id: string

  type: ExpenseType

  amount: number

  notes?: string
}
```

## Notes

Session expenses are flexible line items attached to a session.

Predefined `ExpenseType` values cover common cases (food/drink, tips, transportation, other), but the model is extensible.

Examples:

- `{ type: "food_drink", amount: 25 }`
- `{ type: "tips", amount: 20 }`
- `{ type: "transportation", amount: 18, notes: "Uber" }`

These are intentionally separated from poker operational costs (time purchases, memberships).

Total session expenses are the sum of all line items.

---

# Financial Transactions

```ts
interface FinancialTransaction {
  id: string

  userId: string

  type: FinancialTransactionType

  // Attach to a specific venue OR a venue group (for chain-wide transactions)
  venueId?: string

  venueGroupId?: string

  occurredAt: Date

  notes?: string

  createdAt: Date

  updatedAt: Date
}
```

```ts
type FinancialTransactionType =
  | "membership"
  | "time_purchase"
```

```ts
interface TimePurchase extends FinancialTransaction {
  type: "time_purchase"

  // Actual cash paid (e.g. $99 for a discounted package)
  amount: number
}
```

```ts
interface Membership extends FinancialTransaction {
  type: "membership"

  // Amount paid for the membership period
  amount: number

  // Optional: period covered (e.g. monthly, annual)
  periodStart?: Date

  periodEnd?: Date
}
```

## Notes

These transactions represent actual money movement outside poker buy-ins.

Examples:

- Monthly membership fees (TCH membership valid at all locations — attach to `VenueGroup`)
- Discounted bulk time packages (e.g. 9 hours for $99 = $11/hr)
- Standard hourly time purchases

### Time Purchase Data Entry

The user enters the **amount paid** (e.g. $99). That's it.

Discounted packages (e.g. "9 hrs for $99") are modeled as a cash top-up to a venue group account — the dollar amount is what matters, not the hours.

Session time cost is derived analytically using `sessionDurationHours × venue.currentHourlyRate`. This is an approximation that avoids complex balance accounting and is accurate enough for bankroll tracking purposes.

Time purchases attach to `venueGroupId` when the balance is chain-wide (e.g. TCH), or `venueId` for single-location venues.

These should remain separate from session results.

---

# Cash Sessions

```ts
interface BaseSession {
  id: string

  userId: string

  venueId: string

  gameConfigId: string

  startedAt: Date

  // Null indicates a session that is still in progress or was not closed
  endedAt?: Date

  expenses: SessionExpense[]

  notes?: string

  createdAt: Date

  updatedAt: Date
}
```

```ts
interface CashSession extends BaseSession {
  buyIns: BuyIn[]

  cashOut?: number
}
```

```ts
interface BuyIn {
  amount: number

  occurredAt: Date
}
```

## Notes

Multiple buy-ins support:

- Reloads
- Rebuys
- Topping off
- Multiple bullets in cash games

Profit calculation:

```txt
cashOut - totalBuyIns
```

---

# Tournament Sessions

```ts
interface TournamentSession extends BaseSession {
  tournamentName?: string

  entries: TournamentEntry[]

  payout?: TournamentPayout
}
```

```ts
interface TournamentEntry {
  type:
    | "initial"
    | "reentry"
    | "rebuy"
    | "addon"

  amount: number

  occurredAt?: Date
}
```

```ts
interface TournamentPayout {
  amount: number

  place?: number
}
```

## Notes

Tournament profitability:

```txt
payout - totalEntries
```

This structure supports:

- Multiple bullets
- Rebuys
- Add-ons
- Reentries

Without overcomplicating payout modeling.

---

# Analytics Goals

The application should support:

- Overall bankroll graph
- Total profit/loss
- Profit by venue
- Profit by game type
- Profit by stake level
- BB/hour
- Hourly rate
- Tournament ROI
- Tournament ITM percentage
- Win/loss streaks
- Session duration analysis
- Average buy-in size
- Venue profitability

Potential advanced analytics:

- Profit after time charges
- Profit after memberships
- Estimated effective hourly overhead
- Variance by game type
- Bomb-pot session tagging

---

# Time Charge Philosophy

## Important Design Decision

The app should NOT attempt exact seat-time accounting reconciliation.

Reasons:

- Prepaid discounted time packages
- Remaining balances
- Free hours/promotions
- Time paid from table stack
- Inconsistent casino tracking systems

Instead:

- Actual time purchases are tracked as financial transactions
- Analytics may optionally estimate effective hourly overhead using average rates

This intentionally favors:

- Simplicity
- Consistency
- Practical analytics

Over exact accounting precision.

---

# Suggested Analytics Calculations

## Cash Session Profit

```txt
cashOut - sum(buyIns)
```

## Session Duration

```txt
endedAt - startedAt
```

## Hourly Rate

```txt
profit / sessionHours
```

## BB/Hour

BB is defined as `stakes[1]` — the actual big blind.

For standard two-blind games this is unambiguous. For games with a third blind (e.g. 1/2/5), `stakes[2]` is a straddle or bring-in, not the big blind.

Formula:

```txt
profit / stakes[1] / sessionHours
```

---

# UI/UX Priorities

## High Priority

- Extremely fast session entry
- Persistent recently-used game configs
- Persistent recently-used venues
- Mobile-first workflow
- Clean bankroll charts
- Strong filtering capabilities

## Lower Priority

- Deep customization
- Poker engine correctness
- Complex rule systems

---

# Outstanding Questions / Future Decisions

## 1. Technology Stack

**Resolved.** PWA using React + TypeScript with Supabase backend.

| Layer | Choice |
|---|---|
| Framework | React + TypeScript (Vite) |
| UI | shadcn/ui + Tailwind |
| Backend / DB | Supabase (Postgres + Auth + RLS) |
| Local buffer | Dexie.js (IndexedDB) for offline support |
| Charts | Recharts |
| PWA | Vite PWA plugin |

Rationale:

- Fastest iteration — browser hot reload, no emulator
- Installable on Android and accessible from desktop — data syncs via Supabase
- TypeScript interfaces from spec transfer directly to code
- shadcn/ui + Tailwind is the best rapid UI option for a mobile-first data app
- Supabase Postgres maps naturally to the relational data model
- Supabase row-level security enforces user data isolation at the DB layer
- Dexie.js acts as offline write buffer — sessions logged without connectivity sync when reconnected
- Free tier easily covers personal use; scales to multi-user without infrastructure changes
- If native Android becomes a priority later, the data/business logic layer transfers; only UI changes

---

## 2. Authentication Model

**Resolved.** Supabase Auth with magic link (passwordless email).

- No password to manage
- Session persists on device after first login
- Works across desktop and mobile
- Single user today; multi-user registration deferred until/unless the app is marketed
- Row-level security in Supabase enforces that each authenticated user sees only their own data

---

## 3. Storage Strategy

**Resolved.** Supabase (Postgres) as the primary store, Dexie.js (IndexedDB) as an offline buffer.

- Supabase is the source of truth — relational, queryable, backed up
- Dexie.js buffers writes when offline; syncs to Supabase when connectivity returns
- Data volume is trivially small — sync is fast and reliable
- No self-hosted infrastructure to maintain

---

## 4. BB Definition for Triple-Blind Games

**Resolved.** BB/hour uses `stakes[1]` (the actual big blind) in all cases.

The `stakes[]` array is: `[SB, BB, straddle/bring-in]`. The third element is not the big blind.

The data model supports arbitrary stake arrays without painting analytics into a corner. The analytical BB definition is fixed at index 1.

---

## 5. Tagging System

Potential future feature:

```ts
tags: string[]
```

Possible uses:

- bomb-pots
- private-game
- uncapped
- streamed-game
- deep-stack

Current thinking:

Avoid initially unless real analytical need emerges.

---

## 6. Membership Allocation Analytics

**Resolved.** Memberships are stored as financial transactions only.

Analytical amortization across sessions is deferred. If needed later, it can be added as an optional analytics layer without changing the data model.

---

## 7. Session Time Accuracy

**Resolved.** Session duration is `endedAt - startedAt`. No pause/resume.

- `startedAt` is set when the session is created (defaulting to now, user can adjust)
- `endedAt` is set when the session is closed
- Simple, consistent, low friction
- Pause/resume deferred indefinitely — adds complexity for a rare edge case

---

## 8. Multi-Currency Support

**Deferred.** The model includes `CurrencyCode` on `Venue` to avoid a future corner case, but the UI will default to USD and hide currency selection from the user in v1.

Exchange rate handling, FX conversion, and multi-currency analytics are out of scope until there is a concrete need.

---

## 9. Import/Export

Potential future support:

- CSV export
- JSON backup
- Cloud backup
- Spreadsheet integration

---

## 10. Tournament Metadata

Possible future additions:

- Guaranteed prize pool
- Field size
- Blind structure
- Bounty tournaments
- Satellite tracking

Currently intentionally omitted.

---

# Initial MVP Recommendation

Strong recommendation:

Keep v1 extremely focused.

## Suggested MVP Features

- Venues
- Game configs
- Cash sessions
- Tournament sessions
- Buy-ins/rebuys
- Profit calculations
- Basic charts
- Filters
- Financial transactions
- Notes

Avoid in v1:

- Complex analytics
- Social features
- Deep customization
- Advanced accounting logic
- Hand tracking
- Poker engine concepts
- Multi-currency UI
- Membership amortization analytics
- Session pause/resume

---

# Guiding Philosophy

This application should feel like:

- A fast personal bankroll journal
- With strong analytics
- Not a casino management system
- Not a poker simulator
- Not accounting software

The highest-value feature is:

Reliable long-term data consistency.
