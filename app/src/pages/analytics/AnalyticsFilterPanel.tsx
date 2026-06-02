import { X } from 'lucide-react'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { deriveGameLabel } from '@/types'

export type DateRangePreset = 'all' | 'this_month' | 'last_month' | 'this_year' | 'last_year' | 'custom'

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

export function AnalyticsFilterPanel({ filters, onChange, onClose }: AnalyticsFilterPanelProps) {
  const venues = useVenues()
  const configs = useGameConfigs()

  function updateFilter(key: keyof FilterState, value: string) {
    const updated = { ...filters, [key]: value }

    // Auto-calculate start/end dates if a preset is selected
    if (key === 'datePreset') {
      const now = new Date()
      if (value === 'this_month') {
        const start = new Date(now.getFullYear(), now.getMonth(), 1)
        updated.startDate = start.toISOString().split('T')[0]
        updated.endDate = now.toISOString().split('T')[0]
      } else if (value === 'last_month') {
        const start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
        const end = new Date(now.getFullYear(), now.getMonth(), 0)
        updated.startDate = start.toISOString().split('T')[0]
        updated.endDate = end.toISOString().split('T')[0]
      } else if (value === 'this_year') {
        const start = new Date(now.getFullYear(), 0, 1)
        updated.startDate = start.toISOString().split('T')[0]
        updated.endDate = now.toISOString().split('T')[0]
      } else if (value === 'last_year') {
        const start = new Date(now.getFullYear() - 1, 0, 1)
        const end = new Date(now.getFullYear() - 1, 11, 31)
        updated.startDate = start.toISOString().split('T')[0]
        updated.endDate = end.toISOString().split('T')[0]
      } else if (value === 'all') {
        updated.startDate = ''
        updated.endDate = ''
      }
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
          className="text-[#71717A] hover:text-white transition-colors"
        >
          <X size={16} />
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Date Presets */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-[#71717A] uppercase tracking-wider">Date Range</label>
          <select
            value={filters.datePreset}
            onChange={e => updateFilter('datePreset', e.target.value)}
            className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
          >
            <option value="all">Lifetime (All Dates)</option>
            <option value="this_month">This Month</option>
            <option value="last_month">Last Month</option>
            <option value="this_year">This Year</option>
            <option value="last_year">Last Year</option>
            <option value="custom">Custom Range...</option>
          </select>
        </div>

        {/* Custom Dates */}
        {filters.datePreset === 'custom' && (
          <div className="grid grid-cols-2 gap-2 animate-in fade-in duration-200">
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Start Date</label>
              <input
                type="date"
                value={filters.startDate}
                onChange={e => updateFilter('startDate', e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-2.5 text-xs text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">End Date</label>
              <input
                type="date"
                value={filters.endDate}
                onChange={e => updateFilter('endDate', e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-2.5 text-xs text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              />
            </div>
          </div>
        )}

        {/* Location / Venue */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-bold text-[#71717A] uppercase tracking-wider">Location / Venue</label>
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
          <label className="text-xs font-bold text-[#71717A] uppercase tracking-wider">Blinds / Stakes</label>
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
          <label className="text-xs font-bold text-[#71717A] uppercase tracking-wider">Game Profile</label>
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

      <div className="flex justify-end gap-2 mt-2">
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
          className="text-xs font-bold text-[#71717A] hover:text-white transition-colors py-2 px-3"
        >
          Reset Filters
        </button>
      </div>
    </div>
  )
}
