import { useState } from 'react'
import { useCashSessions } from './useSessions'
import { useTournamentSessions } from './useTournaments'
import { useVenues } from './useVenues'
import { useGameConfigs } from './useGameConfigs'
import { deriveGameLabel } from '@/types'
import { computePresetDates } from '@/pages/analytics/AnalyticsFilterPanel'
import type { DateRangePreset } from '@/pages/analytics/AnalyticsFilterPanel'
import type { Session } from '@/types'

// ── Exported types ─────────────────────────────────────────────────────────

export type FormatFilter = 'all' | 'cash' | 'tournament'

export interface SessionFilterState {
  format:       FormatFilter
  datePreset:   DateRangePreset
  startDate:    string   // only used when datePreset === 'custom'
  endDate:      string
  venueId:      string
  gameConfigId: string
  stakes:       string   // e.g. "$1/$3"
}

export const EMPTY_FILTERS: SessionFilterState = {
  format:       'all',
  datePreset:   'all',
  startDate:    '',
  endDate:      '',
  venueId:      '',
  gameConfigId: '',
  stakes:       '',
}

// ── Hook ───────────────────────────────────────────────────────────────────

function load(key: string): SessionFilterState {
  try {
    const raw = localStorage.getItem(key)
    if (raw) return { ...EMPTY_FILTERS, ...JSON.parse(raw) }
  } catch { /* ignore */ }
  return { ...EMPTY_FILTERS }
}

function save(key: string, f: SessionFilterState) {
  try { localStorage.setItem(key, JSON.stringify(f)) } catch { /* ignore */ }
}

export interface UseSessionFiltersReturn {
  filters:          SessionFilterState
  setFilters:       (f: SessionFilterState) => void
  resetFilters:     () => void
  /** Finished sessions that pass all active filters, sorted newest-first */
  filteredSessions: Session[]
  /** True when any advanced filter (venue/game/stakes) is active */
  hasAdvanced:      boolean
  /** Venue/gameConfig lookup helpers for rendering */
  venueName:        (id: string) => string | undefined
  gameLabel:        (id: string) => string | undefined
}

export function useSessionFilters(storageKey: string): UseSessionFiltersReturn {
  const [filters, setFiltersRaw] = useState<SessionFilterState>(() => load(storageKey))

  const cashSessions  = useCashSessions()
  const tournSessions = useTournamentSessions()
  const venues        = useVenues()
  const gameConfigs   = useGameConfigs()

  function setFilters(f: SessionFilterState) {
    setFiltersRaw(f)
    save(storageKey, f)
  }

  function resetFilters() { setFilters({ ...EMPTY_FILTERS }) }

  // Resolve effective date window
  const effectiveDates = (() => {
    const p = filters.datePreset
    if (p !== 'custom' && p !== 'all') return computePresetDates(p)
    return { startDate: filters.startDate, endDate: filters.endDate }
  })()

  const allSessions      = [...cashSessions, ...tournSessions]
  const finishedSessions = allSessions.filter(s => !!s.endedAt)

  const filteredSessions = finishedSessions
    .filter(s => {
      if (filters.format === 'cash')       return s.kind === 'cash'
      if (filters.format === 'tournament') return s.kind === 'tournament'
      return true
    })
    .filter(s => {
      const ts = new Date(s.startedAt).getTime()
      if (effectiveDates.startDate) {
        if (ts < new Date(effectiveDates.startDate).getTime()) return false
      }
      if (effectiveDates.endDate) {
        const endOfDay = new Date(effectiveDates.endDate).getTime() + 86_399_999
        if (ts > endOfDay) return false
      }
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
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())

  const hasAdvanced = !!(filters.venueId || filters.gameConfigId || filters.stakes)

  function venueName(id: string) { return venues.find(v => v.id === id)?.name }
  function gameLabel(id: string) {
    const g = gameConfigs.find(c => c.id === id)
    return g ? deriveGameLabel(g) : undefined
  }

  return { filters, setFilters, resetFilters, filteredSessions, hasAdvanced, venueName, gameLabel }
}
