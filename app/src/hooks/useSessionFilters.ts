import { useState } from 'react'
import { useCashSessions } from './useSessions'
import { useTournamentSessions } from './useTournaments'
import { useVenues } from './useVenues'
import { useGameConfigs } from './useGameConfigs'
import { deriveGameLabel } from '@/types'
import { filterSessions } from '@/lib/filterSessions'
import type { DateRangePreset } from '@/lib/calendar'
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

  const filteredSessions = filterSessions([...cashSessions, ...tournSessions], filters, gameConfigs)
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())

  const hasAdvanced = !!(filters.venueId || filters.gameConfigId || filters.stakes)

  function venueName(id: string) { return venues.find(v => v.id === id)?.name }
  function gameLabel(id: string) {
    const g = gameConfigs.find(c => c.id === id)
    return g ? deriveGameLabel(g) : undefined
  }

  return { filters, setFilters, resetFilters, filteredSessions, hasAdvanced, venueName, gameLabel }
}
