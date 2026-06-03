/**
 * FilterContext — global session filter state shared across Home and Sessions tabs.
 *
 * Usage:
 *   const { filters, setFilters, resetFilters, hasActiveFilters, hasAdvanced } = useGlobalFilters()
 */
import { createContext, useContext, useState, useCallback, type ReactNode } from 'react'
import { computePresetDates } from '@/pages/analytics/AnalyticsFilterPanel'
import type { DateRangePreset } from '@/pages/analytics/AnalyticsFilterPanel'

// ── Types ──────────────────────────────────────────────────────────────────

export type FormatFilter = 'all' | 'cash' | 'tournament'

export interface SessionFilterState {
  format:       FormatFilter
  datePreset:   DateRangePreset
  startDate:    string   // ISO date string — only meaningful when datePreset === 'custom'
  endDate:      string
  venueId:      string
  gameConfigId: string
  stakes:       string   // e.g. "$1/$3" or ""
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

/** Resolved start/end date strings for the current filter state. */
export function resolveFilterDates(f: SessionFilterState): { startDate: string; endDate: string } {
  if (f.datePreset === 'custom') return { startDate: f.startDate, endDate: f.endDate }
  if (f.datePreset === 'all')    return { startDate: '', endDate: '' }
  // Handle any presets not covered by computePresetDates (e.g. 60d)
  if (f.datePreset === '60d') {
    const now   = new Date()
    const start = new Date(now)
    start.setDate(start.getDate() - 60)
    return { startDate: start.toISOString().split('T')[0], endDate: now.toISOString().split('T')[0] }
  }
  return computePresetDates(f.datePreset)
}

// ── Context ────────────────────────────────────────────────────────────────

const STORAGE_KEY = 'global_session_filters'

function loadFilters(): SessionFilterState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return { ...EMPTY_FILTERS, ...JSON.parse(raw) }
  } catch { /* ignore */ }
  return { ...EMPTY_FILTERS }
}

interface FilterContextValue {
  filters:          SessionFilterState
  setFilters:       (f: SessionFilterState) => void
  resetFilters:     () => void
  hasActiveFilters: boolean   // any filter is non-default
  hasAdvanced:      boolean   // venue / game / stakes is set
}

const FilterContext = createContext<FilterContextValue | null>(null)

export function FilterProvider({ children }: { children: ReactNode }) {
  const [filters, setFiltersRaw] = useState<SessionFilterState>(loadFilters)

  const setFilters = useCallback((f: SessionFilterState) => {
    setFiltersRaw(f)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(f)) } catch { /* ignore */ }
  }, [])

  const resetFilters = useCallback(() => setFilters({ ...EMPTY_FILTERS }), [setFilters])

  const hasAdvanced      = !!(filters.venueId || filters.gameConfigId || filters.stakes)
  const hasActiveFilters = filters.format !== 'all' || filters.datePreset !== 'all' || hasAdvanced

  return (
    <FilterContext.Provider value={{ filters, setFilters, resetFilters, hasActiveFilters, hasAdvanced }}>
      {children}
    </FilterContext.Provider>
  )
}

export function useGlobalFilters(): FilterContextValue {
  const ctx = useContext(FilterContext)
  if (!ctx) throw new Error('useGlobalFilters must be inside <FilterProvider>')
  return ctx
}
