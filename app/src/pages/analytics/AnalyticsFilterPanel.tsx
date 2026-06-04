import { X } from 'lucide-react'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { deriveGameLabel } from '@/types'
import { cn } from '@/lib/utils'

export type DateRangePreset = 'all' | '1d' | '7d' | '30d' | '60d' | '90d' | 'ytd' | 'this_month' | 'last_month' | 'this_year' | 'last_year' | 'custom'

export interface FilterState {
  datePreset: DateRangePreset
  startDate: string
  endDate: string
  venueId: string
  gameConfigId: string
  stakes: string // e.g. "$1/$3", "$2/$5" or empty for all
}

interface AnalyticsFilterPanelProps {
  filters: FilterState
  onChange: (filters: FilterState) => void
  onClose: () => void
}

const QUICK_PRESETS: { id: DateRangePreset; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: '1d', label: '1d' },
  { id: '7d', label: '7d' },
  { id: '30d', label: '30d' },
  { id: '90d', label: '90d' },
  { id: 'ytd', label: 'YTD' },
]

export function computePresetDates(preset: DateRangePreset): { startDate: string; endDate: string } {
  const now = new Date()
  const today = now.toISOString().split('T')[0]
  const daysAgo = (n: number) => {
    const d = new Date(now)
    d.setDate(d.getDate() - n)
    return d.toISOString().split('T')[0]
  }
  switch (preset) {
    case '1d':   return { startDate: daysAgo(1), endDate: today }
    case '7d':   return { startDate: daysAgo(7), endDate: today }
    case '30d':  return { startDate: daysAgo(30), endDate: today }
    case '90d':  return { startDate: daysAgo(90), endDate: today }
    case 'ytd':  return { startDate: `${now.getFullYear()}-01-01`, endDate: today }
    case 'this_month': {
      const start = new Date(now.getFullYear(), now.getMonth(), 1)
      return { startDate: start.toISOString().split('T')[0], endDate: today }
    }
    case 'last_month': {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      const end   = new Date(now.getFullYear(), now.getMonth(), 0)
      return { startDate: start.toISOString().split('T')[0], endDate: end.toISOString().split('T')[0] }
    }
    case 'this_year': {
      return { startDate: `${now.getFullYear()}-01-01`, endDate: today }
    }
    case 'last_year': {
      const y = now.getFullYear() - 1
      return { startDate: `${y}-01-01`, endDate: `${y}-12-31` }
    }
    case 'all':
    case 'custom':
    default:
      return { startDate: '', endDate: '' }
  }
}

export function AnalyticsFilterPanel({ filters, onChange, onClose }: AnalyticsFilterPanelProps) {
  const venues = useVenues()
  const configs = useGameConfigs()

  function updateFilter(key: keyof FilterState, value: string) {
    const updated = { ...filters, [key]: value }
    if (key === 'datePreset') {
      const { startDate, endDate } = computePresetDates(value as DateRangePreset)
      updated.startDate = startDate
      updated.endDate = endDate
    }
    onChange(updated)
  }

  // Extract unique stakes options from game configs
  const stakesOptions = Array.from(
    new Set(configs.map(c => `$${c.stakes[0]}/$${c.stakes[1]}`))
  )

  return (
    <div className="rounded-2xl border border-white/5 bg-[#13131A] p-5 shadow-xl flex flex-col gap-4 animate-in slide-in-from-top-4 duration-200">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-white uppercase tracking-wider">
          Filter Sessions
        </h3>
        <button 
          onClick={onClose}
          className="text-[#D4D4D8] hover:text-white transition-colors"
        >
          <X size={16} />
        </button>
      </div>

      {/* Quick Date Preset Pills */}
      <div className="flex flex-col gap-1.5">
        <label className="text-xs font-bold text-[#D4D4D8] uppercase tracking-wider">Date Range</label>
        <div className="flex gap-1.5 flex-wrap">
          {QUICK_PRESETS.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => updateFilter('datePreset', id)}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
                filters.datePreset === id
                  ? "bg-[#00A3FF] text-white"
                  : "bg-[#1C1C24] text-[#D4D4D8] hover:text-white border border-white/5"
              )}
            >
              {label}
            </button>
          ))}
          <button
            onClick={() => updateFilter('datePreset', 'custom')}
            className={cn(
              "px-3 py-1.5 rounded-lg text-xs font-bold transition-all",
              filters.datePreset === 'custom'
                ? "bg-[#00A3FF] text-white"
                : "bg-[#1C1C24] text-[#D4D4D8] hover:text-white border border-white/5"
            )}
          >
            Custom…
          </button>
        </div>
      </div>

      {/* Custom Dates */}
      {filters.datePreset === 'custom' && (
        <div className="grid grid-cols-2 gap-2 animate-in fade-in duration-200">
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Start Date</label>
            <input
              type="date"
              value={filters.startDate}
              onChange={e => updateFilter('startDate', e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-2.5 text-xs text-white border border-white/5 focus:border-[#00A3FF] outline-none"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">End Date</label>
            <input
              type="date"
              value={filters.endDate}
              onChange={e => updateFilter('endDate', e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-2.5 text-xs text-white border border-white/5 focus:border-[#00A3FF] outline-none"
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Location / Venue */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-[#D4D4D8] uppercase tracking-wider">Location / Venue</label>
          <select
            value={filters.venueId}
            onChange={e => updateFilter('venueId', e.target.value)}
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
          <label className="text-xs font-bold text-[#D4D4D8] uppercase tracking-wider">Blinds / Stakes</label>
          <select
            value={filters.stakes}
            onChange={e => updateFilter('stakes', e.target.value)}
            className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
          >
            <option value="">All Stakes</option>
            {stakesOptions.map(st => (
              <option key={st} value={st}>{st}</option>
            ))}
          </select>
        </div>

        {/* Game Configurations */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-[#D4D4D8] uppercase tracking-wider">Game Profile</label>
          <select
            value={filters.gameConfigId}
            onChange={e => updateFilter('gameConfigId', e.target.value)}
            className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
          >
            <option value="">All Game Types</option>
            {configs.map(c => (
              <option key={c.id} value={c.id}>{deriveGameLabel(c)}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex justify-end gap-2 mt-1">
        <button
          onClick={() => {
            onChange({
              datePreset: 'all',
              startDate: '',
              endDate: '',
              venueId: '',
              gameConfigId: '',
              stakes: '',
            })
          }}
          className="text-xs font-bold text-[#D4D4D8] hover:text-white transition-colors py-2 px-3"
        >
          Reset Filters
        </button>
      </div>
    </div>
  )
}
