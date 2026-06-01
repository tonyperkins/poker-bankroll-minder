import { sessionProfit, sessionDurationHours, deriveGameLabel } from '@/types'
import type { Session, CashSession, TournamentSession, GameConfig, Venue } from '@/types'

// ---------------------------------------------------------------------------
// Derived analytics (spec §7, §10). Everything is computed client-side from
// the session list; nothing is persisted. Money is integer cents; ratios are
// unitless. Every division is guarded — callers get `null` when undefined.
//
// All functions expect FINISHED sessions only (endedAt set, result entered).
// Open/in-progress sessions are excluded from analytics by the caller.
// ---------------------------------------------------------------------------

export interface GroupProfit {
  key: string
  label: string
  profit: number   // cents
  sessions: number
}

const isCash = (s: Session): s is CashSession => s.kind === 'cash'
const isTournament = (s: Session): s is TournamentSession => s.kind === 'tournament'

/** Total invested in one session (buy-ins for cash, entries for tournaments). */
export function totalInvested(s: Session): number {
  return isCash(s)
    ? s.buyIns.reduce((sum, b) => sum + b.amount, 0)
    : s.entries.reduce((sum, e) => sum + e.amount, 0)
}

/** Sum of session profit, in cents. */
export function totalProfit(sessions: Session[]): number {
  return sessions.reduce((sum, s) => sum + (sessionProfit(s) ?? 0), 0)
}

/** Sum of session expenses, in cents. */
export function totalExpenses(sessions: Session[]): number {
  return sessions.reduce((sum, s) => sum + s.expenses.reduce((a, e) => a + e.amount, 0), 0)
}

/** Total hours across sessions. */
export function totalHours(sessions: Session[]): number {
  return sessions.reduce((sum, s) => sum + (sessionDurationHours(s) ?? 0), 0)
}

/** Profit per hour, in cents/hr. null if no measured time. */
export function hourlyRate(sessions: Session[]): number | null {
  const hours = totalHours(sessions)
  return hours > 0 ? totalProfit(sessions) / hours : null
}

/** Fraction of sessions that finished in profit (0..1). null if none. */
export function winRate(sessions: Session[]): number | null {
  if (sessions.length === 0) return null
  const wins = sessions.filter((s) => (sessionProfit(s) ?? 0) > 0).length
  return wins / sessions.length
}

/** Average total invested per session, in cents. null if none. */
export function averageBuyIn(sessions: Session[]): number | null {
  if (sessions.length === 0) return null
  const total = sessions.reduce((sum, s) => sum + totalInvested(s), 0)
  return total / sessions.length
}

/**
 * Aggregate BB/hour across cash sessions (spec §7.4). BB = stakes[1] (dollars);
 * profit is cents. Computed as total-BB-won / total-hours over sessions that
 * have a positive BB and measured time. null if none qualify.
 */
export function bbPerHour(
  sessions: Session[],
  configsById: Map<string, GameConfig>
): number | null {
  let bbWon = 0
  let hours = 0
  for (const s of sessions) {
    if (!isCash(s)) continue
    const cfg = configsById.get(s.gameConfigId)
    const bb = cfg?.stakes?.[1]
    const dur = sessionDurationHours(s)
    const profit = sessionProfit(s)
    if (!bb || bb <= 0 || !dur || dur <= 0 || profit === null) continue
    // profit cents → dollars, then expressed in big blinds.
    bbWon += profit / 100 / bb
    hours += dur
  }
  return hours > 0 ? bbWon / hours : null
}

/** Tournament ROI as a ratio (e.g. 0.34 = +34%). null if no entry money. */
export function tournamentROI(sessions: Session[]): number | null {
  const tourneys = sessions.filter(isTournament)
  let entries = 0
  let payouts = 0
  for (const t of tourneys) {
    entries += t.entries.reduce((sum, e) => sum + e.amount, 0)
    payouts += t.payout?.amount ?? 0
  }
  return entries > 0 ? payouts / entries - 1 : null
}

/** In-the-money rate: fraction of tournaments with a payout > 0. null if none. */
export function tournamentITM(sessions: Session[]): number | null {
  const tourneys = sessions.filter(isTournament)
  if (tourneys.length === 0) return null
  const itm = tourneys.filter((t) => (t.payout?.amount ?? 0) > 0).length
  return itm / tourneys.length
}

function groupBy(
  sessions: Session[],
  keyOf: (s: Session) => string,
  labelOf: (s: Session) => string
): GroupProfit[] {
  const map = new Map<string, GroupProfit>()
  for (const s of sessions) {
    const key = keyOf(s)
    const existing = map.get(key)
    const profit = sessionProfit(s) ?? 0
    if (existing) {
      existing.profit += profit
      existing.sessions += 1
    } else {
      map.set(key, { key, label: labelOf(s), profit, sessions: 1 })
    }
  }
  return [...map.values()].sort((a, b) => b.profit - a.profit)
}

const FAMILY_LABEL: Record<GameConfig['gameFamily'], string> = {
  holdem: "Hold'em",
  omaha: 'Omaha',
  stud: 'Stud',
  draw: 'Draw',
  mixed: 'Mixed',
}

export function profitByVenue(sessions: Session[], venuesById: Map<string, Venue>): GroupProfit[] {
  return groupBy(sessions, (s) => s.venueId, (s) => venuesById.get(s.venueId)?.name ?? 'Unknown venue')
}

export function profitByGameFamily(
  sessions: Session[],
  configsById: Map<string, GameConfig>
): GroupProfit[] {
  return groupBy(
    sessions,
    (s) => configsById.get(s.gameConfigId)?.gameFamily ?? 'unknown',
    (s) => {
      const fam = configsById.get(s.gameConfigId)?.gameFamily
      return fam ? FAMILY_LABEL[fam] : 'Unknown game'
    }
  )
}

export function profitByStake(
  sessions: Session[],
  configsById: Map<string, GameConfig>
): GroupProfit[] {
  return groupBy(
    sessions,
    (s) => s.gameConfigId,
    (s) => {
      const cfg = configsById.get(s.gameConfigId)
      return cfg ? deriveGameLabel(cfg) : 'Unknown stake'
    }
  )
}
