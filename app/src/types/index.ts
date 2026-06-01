export type CurrencyCode = 'USD' | 'EUR' | 'GBP'

export type GameFamily = 'holdem' | 'omaha' | 'stud' | 'draw' | 'mixed'

export type BettingStructure =
  | 'no_limit'
  | 'pot_limit'
  | 'fixed_limit'
  | 'spread_limit'
  | 'cap_limit'

export type ExpenseType = 'food_drink' | 'tips' | 'transportation' | 'other'

export type FinancialTransactionType = 'membership' | 'time_purchase'

export type SessionKind = 'cash' | 'tournament'

// ---------------------------------------------------------------------------
// Sync metadata — present on every top-level record (spec §4.3)
//
// `updatedAt` drives last-write-wins. `deletedAt` is a soft delete. `_dirty`
// is local-only (never sent to Supabase) and marks unsynced local changes.
// ---------------------------------------------------------------------------

export interface SyncFields {
  createdAt: string
  updatedAt: string
  deletedAt?: string
}

// ---------------------------------------------------------------------------
// Venue Group
// ---------------------------------------------------------------------------

export interface VenueGroup extends SyncFields {
  id: string
  userId: string
  name: string
  notes?: string
  isArchived: boolean
}

// ---------------------------------------------------------------------------
// Venue
// ---------------------------------------------------------------------------

export interface Venue extends SyncFields {
  id: string
  userId: string
  venueGroupId?: string
  name: string
  address?: string
  phone?: string
  currency: CurrencyCode
  currentHourlyRate?: number
  notes?: string
  isArchived: boolean
}

// ---------------------------------------------------------------------------
// Game Config
// ---------------------------------------------------------------------------

export interface GameConfig extends SyncFields {
  id: string
  userId: string
  name?: string
  gameFamily: GameFamily
  bettingStructure: BettingStructure
  stakes: number[]
  isArchived: boolean
}

// ---------------------------------------------------------------------------
// Session Expense (JSONB value object on a session)
// ---------------------------------------------------------------------------

export interface SessionExpense {
  id: string
  type: ExpenseType
  amount: number
  notes?: string
}

// ---------------------------------------------------------------------------
// Financial Transactions
// ---------------------------------------------------------------------------

export interface FinancialTransaction extends SyncFields {
  id: string
  userId: string
  type: FinancialTransactionType
  amount: number
  venueId?: string
  venueGroupId?: string
  occurredAt: string
  // membership-only:
  periodStart?: string
  periodEnd?: string
  notes?: string
}

export interface TimePurchase extends FinancialTransaction {
  type: 'time_purchase'
}

export interface Membership extends FinancialTransaction {
  type: 'membership'
}

// ---------------------------------------------------------------------------
// Sessions (discriminated union on `kind`)
// ---------------------------------------------------------------------------

export interface BaseSession extends SyncFields {
  id: string
  userId: string
  kind: SessionKind
  venueId: string
  gameConfigId: string
  startedAt: string
  endedAt?: string
  expenses: SessionExpense[]
  notes?: string
}

export interface BuyIn {
  id: string
  amount: number
  occurredAt: string
}

export interface CashSession extends BaseSession {
  kind: 'cash'
  buyIns: BuyIn[]
  cashOut?: number
}

export type TournamentEntryType = 'initial' | 'reentry' | 'rebuy' | 'addon'

export interface TournamentEntry {
  id: string
  type: TournamentEntryType
  amount: number
  occurredAt?: string
}

export interface TournamentPayout {
  amount: number
  place?: number
}

export interface TournamentSession extends BaseSession {
  kind: 'tournament'
  tournamentName?: string
  entries: TournamentEntry[]
  payout?: TournamentPayout
}

export type Session = CashSession | TournamentSession

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

export function deriveGameLabel(config: GameConfig): string {
  const stakeLabel = config.stakes.join('/')
  const familyMap: Record<GameFamily, string> = {
    holdem: 'NLH',
    omaha: 'PLO',
    stud: 'Stud',
    draw: 'Draw',
    mixed: 'Mixed',
  }
  const structurePrefix: Partial<Record<BettingStructure, string>> = {
    pot_limit: 'PL',
    fixed_limit: 'FL',
    spread_limit: 'SL',
  }
  const prefix = structurePrefix[config.bettingStructure] ?? ''
  const suffix = familyMap[config.gameFamily]
  const gameLabel = prefix ? `${prefix} ${suffix}` : suffix
  return config.name ?? `${stakeLabel} ${gameLabel}`
}

// Round to cents to avoid float drift accumulating in sums (spec §12).
function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function sessionProfit(session: Session): number | null {
  if (session.kind === 'cash') {
    const totalBuyIns = session.buyIns.reduce((sum, b) => sum + b.amount, 0)
    if (session.cashOut === undefined) {
      // Open session (no cashOut, not ended yet) => profit is not yet meaningful.
      if (!session.endedAt) return null
      // Closed but no cashOut recorded => treat cashOut as 0 (busted).
      return round2(0 - totalBuyIns)
    }
    return round2(session.cashOut - totalBuyIns)
  }
  // tournament
  const totalEntries = session.entries.reduce((sum, e) => sum + e.amount, 0)
  const payout = session.payout?.amount ?? 0
  return round2(payout - totalEntries)
}

export function sessionDurationHours(session: BaseSession): number | null {
  if (!session.endedAt) return null
  const ms = new Date(session.endedAt).getTime() - new Date(session.startedAt).getTime()
  return ms / 1000 / 60 / 60
}
