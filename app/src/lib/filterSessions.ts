/**
 * filterSessions — pure utility used by AnalyticsPage and SessionsPage.
 *
 * Takes a raw session array and returns the subset that passes all active
 * filters. Caller is responsible for sorting the result.
 */
import type { Session, GameConfig } from '@/types'
import { resolveFilterDates } from '@/lib/FilterContext'
import type { SessionFilterState } from '@/lib/FilterContext'

export function filterSessions(
  sessions: Session[],
  filters:  SessionFilterState,
  gameConfigs: GameConfig[],
): Session[] {
  const { startDate, endDate } = resolveFilterDates(filters)

  return sessions
    .filter(s => !!s.endedAt)
    .filter(s => {
      if (filters.format === 'cash')       return s.kind === 'cash'
      if (filters.format === 'tournament') return s.kind === 'tournament'
      return true
    })
    .filter(s => {
      const ts = new Date(s.startedAt).getTime()
      if (startDate && ts < new Date(startDate).getTime()) return false
      if (endDate   && ts > new Date(endDate).getTime() + 86_399_999) return false
      return true
    })
    .filter(s => {
      if (filters.venueId      && s.venueId      !== filters.venueId)      return false
      if (filters.gameConfigId && s.gameConfigId !== filters.gameConfigId) return false
      if (filters.stakes) {
        const cfg = gameConfigs.find(c => c.id === s.gameConfigId)
        if (!cfg) return false
        if (`$${cfg.stakes[0]}/$${cfg.stakes[1]}` !== filters.stakes) return false
      }
      return true
    })
}
