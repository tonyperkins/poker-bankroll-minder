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

// ---------------------------------------------------------------------------
// Venue Group
// ---------------------------------------------------------------------------

export interface VenueGroup {
  id: string
  userId: string
  name: string
  notes?: string
  isArchived: boolean
  createdAt: string
  updatedAt: string
}

// ---------------------------------------------------------------------------
// Venue
// ---------------------------------------------------------------------------

export interface Venue {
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
  createdAt: string
  updatedAt: string
}

// ---------------------------------------------------------------------------
// Game Config
// ---------------------------------------------------------------------------

export interface GameConfig {
  id: string
  userId: string
  name?: string
  gameFamily: GameFamily
  bettingStructure: BettingStructure
  stakes: number[]
  isArchived: boolean
  createdAt: string
  updatedAt: string
}

// ---------------------------------------------------------------------------
// Session Expense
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

export interface FinancialTransaction {
  id: string
  userId: string
  type: FinancialTransactionType
  venueId?: string
  venueGroupId?: string
  occurredAt: string
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface TimePurchase extends FinancialTransaction {
  type: 'time_purchase'
  // Actual cash paid (e.g. $99 for a discounted package)
  amount: number
}

export interface Membership extends FinancialTransaction {
  type: 'membership'
  amount: number
  periodStart?: string
  periodEnd?: string
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export interface BaseSession {
  id: string
  userId: string
  venueId: string
  gameConfigId: string
  startedAt: string
  endedAt?: string
  expenses: SessionExpense[]
  notes?: string
  createdAt: string
  updatedAt: string
}

export interface BuyIn {
  amount: number
  occurredAt: string
}

export interface CashSession extends BaseSession {
  type: 'cash'
  buyIns: BuyIn[]
  cashOut?: number
}

export type TournamentEntryType = 'initial' | 'reentry' | 'rebuy' | 'addon'

export interface TournamentEntry {
  type: TournamentEntryType
  amount: number
  occurredAt?: string
}

export interface TournamentPayout {
  amount: number
  place?: number
}

export interface TournamentSession extends BaseSession {
  type: 'tournament'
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

export function sessionProfit(session: Session): number | null {
  if (session.type === 'cash') {
    const totalBuyIns = session.buyIns.reduce((sum, b) => sum + b.amount, 0)
    if (session.cashOut === undefined) {
      // If we don't have an endedAt date, it is definitely active
      if (!session.endedAt) return null
      // If it is completed (has endedAt) but has no cashOut, treat cashOut as 0
      return 0 - totalBuyIns
    }
    return session.cashOut - totalBuyIns
  }
  if (session.type === 'tournament') {
    const totalEntries = session.entries.reduce((sum, e) => sum + e.amount, 0)
    const payout = session.payout?.amount ?? 0
    return payout - totalEntries
  }
  return null
}

export function sessionDurationHours(session: BaseSession): number | null {
  if (!session.endedAt) return null
  const ms = new Date(session.endedAt).getTime() - new Date(session.startedAt).getTime()
  return ms / 1000 / 60 / 60
}
