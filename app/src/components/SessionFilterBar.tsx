/**
 * SessionFilterBar
 *
 * Layout:
 *   [ All | Cash | Trny ]  [filter icon]
 *
 * The filter icon opens a single bottom sheet with:
 *   • Date range section (named shortcuts + day pills + custom FROM/TO)
 *   • Venue / Stakes / Game type
 *
 * Format pills are immediately reactive.
 * Everything inside the sheet is committed on "Apply".
 */
import { useState } from 'react'
import { SlidersHorizontal, X } from 'lucide-react'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { deriveGameLabel } from '@/types'
import { useGlobalFilters } from '@/lib/FilterContext'
import type { SessionFilterState, FormatFilter } from '@/lib/FilterContext'
import { computePresetDates } from '@/pages/analytics/AnalyticsFilterPanel'
import type { DateRangePreset } from '@/pages/analytics/AnalyticsFilterPanel'
import { cn } from '@/lib/utils'

// ── Constants ──────────────────────────────────────────────────────────────

const FORMAT_PILLS: { id: FormatFilter; label: string }[] = [
  { id: 'all',        label: 'All'  },
  { id: 'cash',       label: 'Cash' },
  { id: 'tournament', label: 'Trny' },
]

const NAMED_SHORTCUTS: { id: DateRangePreset; label: string }[] = [
  { id: 'all',        label: 'All'        },
  { id: 'this_month', label: 'This month' },
  { id: 'last_month', label: 'Last month' },
  { id: 'this_year',  label: 'This year'  },
  { id: 'last_year',  label: 'Last year'  },
]

const DAY_PILLS: { id: DateRangePreset; label: string }[] = [
  { id: '7d',  label: '7d'  },
  { id: '30d', label: '30d' },
  { id: '60d', label: '60d' },
  { id: '90d', label: '90d' },
]

// ── Helper ─────────────────────────────────────────────────────────────────

function presetToDates(id: DateRangePreset): { startDate: string; endDate: string } {
  if (id === 'all') return { startDate: '', endDate: '' }
  if (id === '60d') {
    // computePresetDates doesn't have 60d so compute manually
    const now = new Date()
    const d   = new Date(now)
    d.setDate(d.getDate() - 60)
    return { startDate: d.toISOString().split('T')[0], endDate: now.toISOString().split('T')[0] }
  }
  return computePresetDates(id)
}

// ── Component ──────────────────────────────────────────────────────────────

export function SessionFilterBar() {
  const { filters, setFilters, resetFilters } = useGlobalFilters()
  const [showSheet, setShowSheet] = useState(false)

  // Temp state — only committed when "Apply" is tapped
  const [temp, setTemp] = useState<SessionFilterState>(filters)

  const venues      = useVenues()
  const gameConfigs = useGameConfigs()

  const stakesOptions = Array.from(
    new Set(gameConfigs.map(c => `$${c.stakes[0]}/$${c.stakes[1]}`))
  )

  // Badge: count non-default date/advanced filters on committed state
  const badgeCount = [
    filters.datePreset !== 'all' ? 1 : 0,
    filters.venueId      ? 1 : 0,
    filters.gameConfigId ? 1 : 0,
    filters.stakes       ? 1 : 0,
  ].reduce((a, b) => a + b, 0)

  // ── Sheet helpers ─────────────────────────────────────────────────────────

  function openSheet() {
    setTemp({ ...filters })
    setShowSheet(true)
  }

  function applySheet() {
    setFilters(temp)
    setShowSheet(false)
  }

  function resetSheet() {
    resetFilters()
    setShowSheet(false)
  }

  function setTempPreset(id: DateRangePreset) {
    const dates = presetToDates(id)
    setTemp(t => ({ ...t, datePreset: id, startDate: dates.startDate, endDate: dates.endDate }))
  }

  function setTempCustomDate(field: 'startDate' | 'endDate', value: string) {
    setTemp(t => ({ ...t, datePreset: 'custom', [field]: value }))
  }

  function setTempField(key: keyof SessionFilterState, value: string) {
    setTemp(t => ({ ...t, [key]: value }))
  }

  // Derived display dates for the custom inputs
  const displayStart = temp.startDate
  const displayEnd   = temp.endDate

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <>
      {/* ── Main bar: format pills + filter icon ──────────────────────── */}
      <div className="flex items-center gap-2">
        {/* Format pills */}
        <div className="flex-1 grid grid-cols-3 gap-1.5 bg-[#1C1C24] p-1 rounded-xl">
          {FORMAT_PILLS.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setFilters({ ...filters, format: id })}
              className={cn(
                'rounded-lg py-1.5 text-center text-[15px] font-bold transition-all',
                filters.format === id
                  ? 'bg-[#00A3FF] text-white shadow-md'
                  : 'text-[#71717A] hover:text-[#A1A1AA]'
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Filter icon — same height as pill row */}
        <button
          onClick={openSheet}
          className={cn(
            'relative flex items-center justify-center w-11 h-11 rounded-xl transition-all shrink-0',
            badgeCount > 0
              ? 'text-[#00A3FF] bg-[#00A3FF]/10'
              : 'text-[#71717A] bg-[#1C1C24] hover:text-[#A1A1AA]'
          )}
          aria-label="Open filters"
        >
          <SlidersHorizontal size={17} />
          {badgeCount > 0 && (
            <span className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-[#00A3FF] text-[9px] font-bold text-white leading-none">
              {badgeCount}
            </span>
          )}
        </button>
      </div>

      {/* ── Filter sheet ──────────────────────────────────────────────────── */}
      {showSheet && (
        <>
          <div className="fixed inset-0 z-50 bg-black/70" onClick={() => setShowSheet(false)} />
          <div className="fixed inset-x-0 bottom-0 z-[60] flex flex-col gap-5 rounded-t-2xl bg-[#13131A] border-t border-white/5 p-5 pb-10 shadow-2xl animate-in slide-in-from-bottom duration-200 max-h-[90dvh] overflow-y-auto">

            {/* Sheet header */}
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">Filters</h3>
              <button onClick={() => setShowSheet(false)} className="text-[#71717A] hover:text-white">
                <X size={18} />
              </button>
            </div>

            {/* ── Date Range ───────────────────────────────────────────── */}
            <div className="flex flex-col gap-3">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Date Range</label>

              {/* Named shortcuts */}
              <div className="flex flex-wrap gap-2">
                {NAMED_SHORTCUTS.map(({ id, label }) => (
                  <button
                    key={id}
                    onClick={() => setTempPreset(id)}
                    className={cn(
                      'px-3 py-1.5 rounded-xl text-xs font-bold transition-all border',
                      temp.datePreset === id
                        ? 'bg-[#00A3FF] text-white border-transparent'
                        : 'bg-[#1C1C24] text-[#71717A] border-white/5 hover:text-white'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Day pills */}
              <div className="flex gap-2">
                {DAY_PILLS.map(({ id, label }) => (
                  <button
                    key={id}
                    onClick={() => setTempPreset(id)}
                    className={cn(
                      'flex-1 py-1.5 rounded-xl text-xs font-bold transition-all border',
                      temp.datePreset === id
                        ? 'bg-[#00A3FF] text-white border-transparent'
                        : 'bg-[#1C1C24] text-[#71717A] border-white/5 hover:text-white'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Custom date inputs */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">From</label>
                  <input
                    type="date"
                    value={displayStart}
                    max={displayEnd || undefined}
                    onChange={e => setTempCustomDate('startDate', e.target.value)}
                    className="w-full rounded-xl bg-[#1C1C24] px-3 py-2.5 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none font-semibold"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">To</label>
                  <input
                    type="date"
                    value={displayEnd}
                    min={displayStart || undefined}
                    onChange={e => setTempCustomDate('endDate', e.target.value)}
                    className="w-full rounded-xl bg-[#1C1C24] px-3 py-2.5 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none font-semibold"
                  />
                </div>
              </div>
            </div>

            {/* ── Venue ────────────────────────────────────────────────── */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Venue</label>
              <select
                value={temp.venueId}
                onChange={e => setTempField('venueId', e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              >
                <option value="">All Venues</option>
                {venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            </div>

            {/* ── Stakes ───────────────────────────────────────────────── */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Blinds / Stakes</label>
              <select
                value={temp.stakes}
                onChange={e => setTempField('stakes', e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              >
                <option value="">All Stakes</option>
                {stakesOptions.map(st => <option key={st} value={st}>{st}</option>)}
              </select>
            </div>

            {/* ── Game type ────────────────────────────────────────────── */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Game Type</label>
              <select
                value={temp.gameConfigId}
                onChange={e => setTempField('gameConfigId', e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              >
                <option value="">All Game Types</option>
                {gameConfigs.map(c => <option key={c.id} value={c.id}>{deriveGameLabel(c)}</option>)}
              </select>
            </div>

            {/* ── Actions ──────────────────────────────────────────────── */}
            <div className="flex items-center justify-between pt-1">
              <button
                onClick={resetSheet}
                className="text-xs font-bold text-[#71717A] hover:text-white transition-colors py-2"
              >
                Reset all
              </button>
              <button
                onClick={applySheet}
                className="rounded-xl bg-[#00A3FF] px-8 py-3 text-sm font-bold text-white hover:bg-[#008CE0] transition-colors"
              >
                Apply
              </button>
            </div>

          </div>
        </>
      )}
    </>
  )
}
