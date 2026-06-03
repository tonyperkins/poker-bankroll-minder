/**
 * SessionFilterBar — shared filter UI used on both Home and Sessions tabs.
 *
 * Layout:
 *   Row 1: Format pills  All | Cash | Trny
 *   Row 2: Date strip    All | 1d | 7d | 30d | 90d | YTD | Custom  [⚙]
 *
 * Reads/writes filter state directly from FilterContext — no props needed
 * for filter state. The gear icon opens an advanced bottom sheet (venue /
 * stakes / game type). "Custom" opens a date-range picker bottom sheet.
 */
import { useState } from 'react'
import { Settings2, X, CalendarRange } from 'lucide-react'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { deriveGameLabel } from '@/types'
import { useGlobalFilters } from '@/lib/FilterContext'
import type { FormatFilter } from '@/lib/FilterContext'
import type { DateRangePreset } from '@/pages/analytics/AnalyticsFilterPanel'
import { cn } from '@/lib/utils'

// ── Constants ──────────────────────────────────────────────────────────────

const FORMAT_PILLS: { id: FormatFilter; label: string }[] = [
  { id: 'all',        label: 'All'  },
  { id: 'cash',       label: 'Cash' },
  { id: 'tournament', label: 'Trny' },
]

const DATE_PILLS: { id: DateRangePreset; label: string }[] = [
  { id: 'all',    label: 'All'    },
  { id: '1d',     label: '1d'     },
  { id: '7d',     label: '7d'     },
  { id: '30d',    label: '30d'    },
  { id: '90d',    label: '90d'    },
  { id: 'ytd',    label: 'YTD'   },
  { id: 'custom', label: 'Custom' },
]

const PILL_ACTIVE = 'bg-[#00A3FF] text-white shadow-md'
const PILL_INACT  = 'bg-[#1C1C24] text-[#71717A] hover:text-[#A1A1AA]'

// ── Component ──────────────────────────────────────────────────────────────

export function SessionFilterBar() {
  const { filters, setFilters, resetFilters, hasAdvanced } = useGlobalFilters()

  const [showAdvanced, setShowAdvanced]   = useState(false)
  const [showCustom,   setShowCustom]     = useState(false)

  // Temporary state for the custom date picker (committed on Apply)
  const [tempStart, setTempStart] = useState(filters.startDate)
  const [tempEnd,   setTempEnd]   = useState(filters.endDate)

  const venues      = useVenues()
  const gameConfigs = useGameConfigs()

  const stakesOptions = Array.from(
    new Set(gameConfigs.map(c => `$${c.stakes[0]}/$${c.stakes[1]}`))
  )

  const advancedCount = [filters.venueId, filters.gameConfigId, filters.stakes].filter(Boolean).length

  // ── Setters ──────────────────────────────────────────────────────────────

  function setFormat(format: FormatFilter) {
    setFilters({ ...filters, format })
  }

  function setDate(id: DateRangePreset) {
    if (id === 'custom') {
      // Pre-fill temp dates from current state or today
      const today = new Date().toISOString().split('T')[0]
      setTempStart(filters.startDate || today)
      setTempEnd(filters.endDate     || today)
      setShowCustom(true)
      return
    }
    setFilters({ ...filters, datePreset: id, startDate: '', endDate: '' })
  }

  function applyCustom() {
    setFilters({ ...filters, datePreset: 'custom', startDate: tempStart, endDate: tempEnd })
    setShowCustom(false)
  }

  function setAdvanced(key: string, value: string) {
    setFilters({ ...filters, [key]: value })
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  // Human-readable label for the custom date range (shown in pill when active)
  const customLabel = (() => {
    if (filters.datePreset !== 'custom' || !filters.startDate) return 'Custom'
    const fmt = (s: string) => {
      const d = new Date(s)
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    }
    if (filters.endDate && filters.endDate !== filters.startDate) {
      return `${fmt(filters.startDate)} – ${fmt(filters.endDate)}`
    }
    return fmt(filters.startDate)
  })()

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      <div className="flex flex-col gap-2">
        {/* Row 1: Format pills */}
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

        {/* Row 2: Date strip + gear */}
        <div className="flex items-center gap-1.5">
          <div className="flex-1 flex gap-1.5 overflow-x-auto scrollbar-none">
            {DATE_PILLS.map(({ id, label }) => (
              <button
                key={id}
                onClick={() => setDate(id)}
                className={cn(
                  'shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold transition-all',
                  filters.datePreset === id ? PILL_ACTIVE : PILL_INACT,
                  // Wider pill for the custom range label
                  id === 'custom' && filters.datePreset === 'custom' && filters.startDate
                    ? 'max-w-[120px] truncate'
                    : ''
                )}
              >
                {id === 'custom' ? customLabel : label}
              </button>
            ))}
          </div>

          {/* Advanced filter gear */}
          <button
            onClick={() => setShowAdvanced(true)}
            className={cn(
              'relative shrink-0 flex items-center justify-center w-8 h-8 rounded-xl transition-all',
              hasAdvanced
                ? 'text-[#00A3FF] bg-[#00A3FF]/10'
                : 'text-[#71717A] bg-[#1C1C24] hover:text-[#A1A1AA]'
            )}
            aria-label="Advanced filters"
          >
            <Settings2 size={15} />
            {advancedCount > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#00A3FF] text-[9px] font-bold text-white leading-none">
                {advancedCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* ── Custom date range picker ─────────────────────────────────────── */}
      {showCustom && (
        <>
          <div className="fixed inset-0 z-50 bg-black/70" onClick={() => setShowCustom(false)} />
          <div className="fixed inset-x-0 bottom-0 z-[60] rounded-t-2xl bg-[#13131A] border-t border-white/5 p-5 pb-10 shadow-2xl animate-in slide-in-from-bottom duration-200">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <CalendarRange size={16} className="text-[#00A3FF]" />
                <h3 className="text-sm font-bold text-white uppercase tracking-wider">Date Range</h3>
              </div>
              <button onClick={() => setShowCustom(false)} className="text-[#71717A] hover:text-white">
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-5">
              {/* From */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">From</label>
                <div className="relative">
                  <input
                    type="date"
                    value={tempStart}
                    max={tempEnd || undefined}
                    onChange={e => setTempStart(e.target.value)}
                    className="w-full rounded-xl bg-[#1C1C24] px-3 py-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none font-semibold"
                  />
                </div>
              </div>

              {/* To */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">To</label>
                <div className="relative">
                  <input
                    type="date"
                    value={tempEnd}
                    min={tempStart || undefined}
                    onChange={e => setTempEnd(e.target.value)}
                    className="w-full rounded-xl bg-[#1C1C24] px-3 py-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none font-semibold"
                  />
                </div>
              </div>
            </div>

            {/* Quick shortcuts */}
            <div className="flex gap-2 mb-5">
              {[
                { label: 'This month', fn: () => {
                  const now = new Date()
                  setTempStart(new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0])
                  setTempEnd(now.toISOString().split('T')[0])
                }},
                { label: 'Last month', fn: () => {
                  const now = new Date()
                  const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
                  const end   = new Date(now.getFullYear(), now.getMonth(), 0)
                  setTempStart(start.toISOString().split('T')[0])
                  setTempEnd(end.toISOString().split('T')[0])
                }},
                { label: 'This year', fn: () => {
                  const now = new Date()
                  setTempStart(`${now.getFullYear()}-01-01`)
                  setTempEnd(now.toISOString().split('T')[0])
                }},
              ].map(({ label, fn }) => (
                <button
                  key={label}
                  onClick={fn}
                  className="flex-1 rounded-xl bg-[#1C1C24] px-2 py-2 text-[11px] font-bold text-[#8b92a9] hover:text-white hover:bg-white/5 transition-colors border border-white/5"
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setShowCustom(false)}
                className="flex-1 rounded-xl border border-white/10 py-3 text-sm font-bold text-[#71717A] hover:text-white transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={applyCustom}
                disabled={!tempStart || !tempEnd}
                className="flex-1 rounded-xl bg-[#00A3FF] py-3 text-sm font-bold text-white disabled:opacity-40 hover:bg-[#008CE0] transition-colors"
              >
                Apply
              </button>
            </div>
          </div>
        </>
      )}

      {/* ── Advanced filters bottom sheet ────────────────────────────────── */}
      {showAdvanced && (
        <>
          <div className="fixed inset-0 z-50 bg-black/70" onClick={() => setShowAdvanced(false)} />
          <div className="fixed inset-x-0 bottom-0 z-[60] flex flex-col gap-4 rounded-t-2xl bg-[#13131A] border-t border-white/5 p-5 pb-10 shadow-2xl animate-in slide-in-from-bottom duration-200">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">Advanced Filters</h3>
              <button onClick={() => setShowAdvanced(false)} className="text-[#71717A] hover:text-white">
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
                {venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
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
                {stakesOptions.map(st => <option key={st} value={st}>{st}</option>)}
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
                {gameConfigs.map(c => <option key={c.id} value={c.id}>{deriveGameLabel(c)}</option>)}
              </select>
            </div>

            <div className="flex items-center justify-between pt-1">
              <button
                onClick={() => { resetFilters(); setShowAdvanced(false) }}
                className="text-xs font-bold text-[#71717A] hover:text-white transition-colors py-2"
              >
                Reset all filters
              </button>
              <button
                onClick={() => setShowAdvanced(false)}
                className="rounded-xl bg-[#00A3FF] px-6 py-2.5 text-xs font-bold text-white hover:bg-[#008CE0] transition-colors"
              >
                Done
              </button>
            </div>
          </div>
        </>
      )}
    </>
  )
}
