/**
 * SessionFilterBar
 *
 * Renders:
 *   Row 1 — Format pills:  All | Cash | Trny
 *   Row 2 — Date strip:    All | 1d | 7d | 30d | 90d | YTD  [⚙]
 *   Sheet  — Advanced:     Venue / Stakes / Game type (bottom sheet, badge when active)
 */
import { useState } from 'react'
import { Settings2, X } from 'lucide-react'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { deriveGameLabel } from '@/types'
import { computePresetDates } from '@/pages/analytics/AnalyticsFilterPanel'
import type { DateRangePreset } from '@/pages/analytics/AnalyticsFilterPanel'
import type { SessionFilterState, FormatFilter } from '@/hooks/useSessionFilters'
import { EMPTY_FILTERS } from '@/hooks/useSessionFilters'
import { cn } from '@/lib/utils'

// ── Constants ──────────────────────────────────────────────────────────────

const FORMAT_PILLS: { id: FormatFilter; label: string }[] = [
  { id: 'all',        label: 'All'  },
  { id: 'cash',       label: 'Cash' },
  { id: 'tournament', label: 'Trny' },
]

const DATE_PILLS: { id: DateRangePreset; label: string }[] = [
  { id: 'all',  label: 'All'  },
  { id: '1d',   label: '1d'   },
  { id: '7d',   label: '7d'   },
  { id: '30d',  label: '30d'  },
  { id: '90d',  label: '90d'  },
  { id: 'ytd',  label: 'YTD'  },
]

// Shared pill styles
const PILL_BASE    = 'px-3 py-1.5 rounded-xl text-xs font-bold transition-all'
const PILL_ACTIVE  = 'bg-[#00A3FF] text-white shadow-md'
const PILL_INACT   = 'bg-[#1C1C24] text-[#71717A] hover:text-[#A1A1AA]'

// ── Props ──────────────────────────────────────────────────────────────────

interface SessionFilterBarProps {
  filters:    SessionFilterState
  onChange:   (f: SessionFilterState) => void
  onReset:    () => void
  hasAdvanced: boolean
}

// ── Component ──────────────────────────────────────────────────────────────

export function SessionFilterBar({ filters, onChange, onReset, hasAdvanced }: SessionFilterBarProps) {
  const [showAdvanced, setShowAdvanced] = useState(false)

  const venues      = useVenues()
  const gameConfigs = useGameConfigs()

  const stakesOptions = Array.from(
    new Set(gameConfigs.map(c => `$${c.stakes[0]}/$${c.stakes[1]}`))
  )

  function setFormat(format: FormatFilter) {
    onChange({ ...filters, format })
  }

  function setDate(datePreset: DateRangePreset) {
    const dates = datePreset !== 'all' ? computePresetDates(datePreset) : { startDate: '', endDate: '' }
    onChange({ ...filters, datePreset, ...dates })
  }

  function setAdvanced(key: keyof SessionFilterState, value: string) {
    onChange({ ...filters, [key]: value })
  }

  const advancedActiveCount = [filters.venueId, filters.gameConfigId, filters.stakes]
    .filter(Boolean).length

  return (
    <div className="flex flex-col gap-2">

      {/* Row 1: Format pills (All / Cash / Trny) */}
      <div className="grid grid-cols-3 gap-1.5 bg-[#1C1C24] p-1 rounded-xl">
        {FORMAT_PILLS.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setFormat(id)}
            className={cn(
              'rounded-lg py-1.5 text-center text-[15px] font-bold transition-all',
              filters.format === id ? PILL_ACTIVE : 'text-[#71717A] hover:text-[#A1A1AA]'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Row 2: Date strip + gear icon */}
      <div className="flex items-center gap-1.5">
        <div className="flex-1 flex gap-1.5 overflow-x-auto scrollbar-none">
          {DATE_PILLS.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setDate(id)}
              className={cn(PILL_BASE, 'shrink-0', filters.datePreset === id ? PILL_ACTIVE : PILL_INACT)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Advanced filter trigger */}
        <button
          onClick={() => setShowAdvanced(true)}
          className={cn(
            'relative shrink-0 flex items-center justify-center w-8 h-8 rounded-xl transition-all',
            hasAdvanced ? 'text-[#00A3FF] bg-[#00A3FF]/10' : 'text-[#71717A] bg-[#1C1C24] hover:text-[#A1A1AA]'
          )}
          aria-label="Advanced filters"
        >
          <Settings2 size={16} />
          {advancedActiveCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#00A3FF] text-[9px] font-bold text-white">
              {advancedActiveCount}
            </span>
          )}
        </button>
      </div>

      {/* Advanced filter bottom sheet */}
      {showAdvanced && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40 bg-black/60"
            onClick={() => setShowAdvanced(false)}
          />

          {/* Sheet */}
          <div className="fixed inset-x-0 bottom-0 z-50 flex flex-col gap-4 rounded-t-2xl bg-[#13131A] border-t border-white/5 p-5 pb-10 shadow-2xl animate-in slide-in-from-bottom duration-200">
            {/* Header */}
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                Advanced Filters
              </h3>
              <button
                onClick={() => setShowAdvanced(false)}
                className="text-[#71717A] hover:text-white transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            {/* Venue */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Venue</label>
              <select
                value={filters.venueId}
                onChange={e => setAdvanced('venueId', e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              >
                <option value="">All Venues</option>
                {venues.map(v => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>

            {/* Stakes */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Blinds / Stakes</label>
              <select
                value={filters.stakes}
                onChange={e => setAdvanced('stakes', e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              >
                <option value="">All Stakes</option>
                {stakesOptions.map(st => (
                  <option key={st} value={st}>{st}</option>
                ))}
              </select>
            </div>

            {/* Game type */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Game Type</label>
              <select
                value={filters.gameConfigId}
                onChange={e => setAdvanced('gameConfigId', e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              >
                <option value="">All Game Types</option>
                {gameConfigs.map(c => (
                  <option key={c.id} value={c.id}>{deriveGameLabel(c)}</option>
                ))}
              </select>
            </div>

            {/* Actions */}
            <div className="flex items-center justify-between pt-1">
              <button
                onClick={() => { onReset(); setShowAdvanced(false) }}
                className="text-xs font-bold text-[#71717A] hover:text-white transition-colors py-2"
              >
                Reset all filters
              </button>
              <button
                onClick={() => setShowAdvanced(false)}
                className="rounded-xl bg-[#00A3FF] px-5 py-2 text-xs font-bold text-white transition-all hover:bg-[#008CE0]"
              >
                Done
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
