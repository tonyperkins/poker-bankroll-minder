import { useState } from 'react'
import { Menu, Filter } from 'lucide-react'
import { useCashSessions, useOpenCashSession } from '@/hooks/useSessions'
import { useTournamentSessions, useOpenTournamentSession } from '@/hooks/useTournaments'
import { useAllGameConfigs } from '@/hooks/useGameConfigs'
import { useAllVenues } from '@/hooks/useVenues'
import { sessionProfit, sessionDurationHours } from '@/types'
import type { GameConfig, Venue } from '@/types'
import { formatCurrency } from '@/lib/utils'
import {
  winRate,
  averageBuyIn,
  tournamentROI,
  tournamentITM,
  profitByVenue,
  profitByGameFamily,
  profitByStake,
} from '@/lib/analytics'
import { AnalyticsFilterPanel, type FilterState, computePresetDates, type DateRangePreset } from './analytics/AnalyticsFilterPanel'
import { ProfitBreakdownCard } from './analytics/ProfitBreakdownCard'
import { ActiveSessionCard } from './sessions/ActiveSessionCard'
import { ActiveTournamentCard } from './sessions/ActiveTournamentCard'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import { cn } from '@/lib/utils'

type FilterSegment = 'all' | 'tournament' | 'cashgame'

const SEGMENTS: { id: FilterSegment; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'tournament', label: 'Tournament' },
  { id: 'cashgame', label: 'Cash' },
]

const STORAGE_KEY = 'analytics_prefs'

function loadPrefs(): { segment: FilterSegment; filters: FilterState } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) return JSON.parse(raw)
  } catch { /* ignore */ }
  return {
    segment: 'all',
    filters: { datePreset: 'all', startDate: '', endDate: '', venueId: '', gameConfigId: '', stakes: '' },
  }
}

export function AnalyticsPage() {
  const [segment, setSegmentRaw] = useState<FilterSegment>(() => loadPrefs().segment)
  const [filters, setFiltersRaw] = useState<FilterState>(() => loadPrefs().filters)
  const [showFilters, setShowFilters] = useState(false)
  const gameConfigs = useAllGameConfigs()
  const venues = useAllVenues()

  function setSegment(s: FilterSegment) {
    setSegmentRaw(s)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ segment: s, filters })) } catch { /* ignore */ }
  }

  function setFilters(f: FilterState) {
    setFiltersRaw(f)
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ segment, filters: f })) } catch { /* ignore */ }
  }

  const openSession = useOpenCashSession()
  const openTournament = useOpenTournamentSession()
  const cashSessions = useCashSessions()
  const tournSessions = useTournamentSessions()

  // Combine, filter, and sort both session types chronologically
  const allSessions = [...cashSessions, ...tournSessions]
  const finishedSessions = allSessions.filter(s => !!s.endedAt)

  // Resolve effective date bounds — derived presets take priority over raw strings
  const effectiveDates = (() => {
    const p = filters.datePreset
    if (p !== 'custom' && p !== 'all') return computePresetDates(p)
    return { startDate: filters.startDate, endDate: filters.endDate }
  })()

  const QUICK_PRESETS_LIST: { id: DateRangePreset; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: '1d', label: '1d' },
    { id: '7d', label: '7d' },
    { id: '30d', label: '30d' },
    { id: '90d', label: '90d' },
    { id: 'ytd', label: 'YTD' },
  ]

  const filteredSessions = finishedSessions
    .filter(s => {
      // 1. Segment Tabs filter
      if (segment === 'tournament') return s.kind === 'tournament'
      if (segment === 'cashgame') return s.kind === 'cash'
      return true  // 'all'
    })
    .filter(s => {
      // 2. Date Range
      if (effectiveDates.startDate) {
        const start = new Date(effectiveDates.startDate).getTime()
        if (new Date(s.startedAt).getTime() < start) return false
      }
      if (effectiveDates.endDate) {
        const end = new Date(effectiveDates.endDate).getTime() + (24 * 60 * 60 * 1000 - 1)
        if (new Date(s.startedAt).getTime() > end) return false
      }
      // 3. Venue
      if (filters.venueId && s.venueId !== filters.venueId) return false
      // 4. Game Config
      if (filters.gameConfigId && s.gameConfigId !== filters.gameConfigId) return false
      // 5. Stakes
      if (filters.stakes) {
        const config = gameConfigs.find(c => c.id === s.gameConfigId)
        if (!config) return false
        if (`$${config.stakes[0]}/$${config.stakes[1]}` !== filters.stakes) return false
      }
      return true
    })
    .sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime())

  // Generate running bankroll data points
  let currentCumulative = 0
  const chartData = filteredSessions.map(s => {
    const profit = sessionProfit(s) ?? 0
    currentCumulative += profit
    const d = new Date(s.startedAt)
    return {
      ts: d.getTime(),
      date: d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
      rawDate: d,
      earnings: currentCumulative,
      profit,
    }
  })

  // Subsample X-axis ticks so at most ~6 labels appear regardless of session count
  const xTickIndices = (() => {
    const n = chartData.length
    if (n <= 6) return chartData.map((_, i) => i)
    const step = Math.ceil(n / 5)
    const indices = []
    for (let i = 0; i < n; i += step) indices.push(i)
    if (indices[indices.length - 1] !== n - 1) indices.push(n - 1)
    return indices
  })()
  const xTicks = xTickIndices.map(i => chartData[i]?.ts).filter(Boolean)

  // Date Range labels
  const startDateStr = chartData.length > 0
    ? chartData[0].rawDate.toLocaleDateString(undefined, { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '—'
  const endDateStr = chartData.length > 0
    ? chartData[chartData.length - 1].rawDate.toLocaleDateString(undefined, { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '—'

  // Calculations for filtered stats
  const filteredProfit = filteredSessions.reduce((sum, s) => {
    const p = sessionProfit(s)
    return sum + (p ?? 0)
  }, 0)

  const filteredHours = filteredSessions.reduce((sum, s) => {
    const d = sessionDurationHours(s)
    return sum + (d ?? 0)
  }, 0)

  const filteredHourlyRate = filteredHours > 0 ? filteredProfit / filteredHours : 0

  // --- Analytics catalog (spec §10) over the filtered set --------------------
  const configsById = new Map<string, GameConfig>(gameConfigs.map((c) => [c.id, c as GameConfig]))
  const venuesById = new Map<string, Venue>(venues.map((v) => [v.id, v as Venue]))

  const filteredWinRate = winRate(filteredSessions)
  const filteredAvgBuyIn = averageBuyIn(filteredSessions)

  const filteredTournaments = filteredSessions.filter((s) => s.kind === 'tournament')
  const roi = tournamentROI(filteredSessions)
  const itm = tournamentITM(filteredSessions)

  const byVenue = profitByVenue(filteredSessions, venuesById)
  const byGame = profitByGameFamily(filteredSessions, configsById)
  const byStake = profitByStake(filteredSessions, configsById)

  const fmtPct = (frac: number | null) => (frac === null ? '—' : `${(frac * 100).toFixed(0)}%`)
  const fmtSignedPct = (frac: number | null) =>
    frac === null ? '—' : `${frac >= 0 ? '+' : ''}${(frac * 100).toFixed(0)}%`

  const hasActiveFilters = filters.datePreset !== 'all' || !!filters.venueId || !!filters.gameConfigId || !!filters.stakes

  return (
    <div className="flex flex-col gap-3 p-3">
      {/* Target App Header */}
      <div className="flex items-center justify-between mt-1">
        <div className="flex items-center gap-3">
          <button className="icon-btn text-white hover:bg-white/10">
            <Menu size={24} />
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
              Poker Bankroll Minder
            </h1>
          </div>
        </div>
        <button
          onClick={() => setShowFilters(!showFilters)}
          className={cn(
            "p-2 rounded-lg transition-colors hover:bg-white/10 relative",
            showFilters || hasActiveFilters ? "text-[#00A3FF]" : "text-[#71717A]"
          )}
        >
          <Filter size={22} className="fill-current" />
          {hasActiveFilters && (
            <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[#00A3FF]" />
          )}
        </button>
      </div>

      {/* Segment Selector — top of page */}
      <div className="grid grid-cols-3 gap-1.5 bg-[#1C1C24] p-1 rounded-xl">
        {SEGMENTS.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setSegment(id)}
            className={cn(
              "rounded-lg py-1.5 text-center text-[15px] font-bold capitalize transition-all",
              segment === id
                ? "bg-[#00A3FF] text-white shadow-md scale-[1.02]"
                : "text-[#71717A] hover:text-[#A1A1AA]"
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Filter Overlay panel */}
      {showFilters && (
        <AnalyticsFilterPanel
          filters={filters}
          onChange={setFilters}
          onClose={() => setShowFilters(false)}
        />
      )}

      {/* Active Session Alert Banners */}
      {openSession && (
        <ActiveSessionCard session={openSession} />
      )}
      {openTournament && (
        <ActiveTournamentCard session={openTournament} />
      )}

      {/* Main Total Earnings Chart Card */}
      <div className="rounded-xl bg-[#13131A] px-3 pt-3 pb-2 border border-white/5 shadow-xl flex flex-col gap-2">
        {/* Key stats bar above graph */}
        <div className="flex items-center justify-between">
          <p className={`text-2xl font-extrabold tracking-tight ${filteredProfit >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
            }`}>
            {filteredProfit >= 0 ? '+' : ''}{formatCurrency(filteredProfit)}
          </p>
          <div className="flex gap-3 text-right">
            <div>
              <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">Win Rate</p>
              <p className="text-xs font-extrabold text-white">{fmtPct(filteredWinRate)}</p>
            </div>
            <div>
              <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">/hr</p>
              <p className={`text-xs font-extrabold ${filteredHourlyRate >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                }`}>
                {filteredHourlyRate >= 0 ? '+' : ''}{formatCurrency(filteredHourlyRate)}
              </p>
            </div>
            <div>
              <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">Avg Buy-in</p>
              <p className="text-xs font-extrabold text-white">
                {filteredAvgBuyIn === null ? '—' : formatCurrency(filteredAvgBuyIn)}
              </p>
            </div>
          </div>
        </div>

        <div className="text-[9px] font-semibold text-[#71717A]">
          {startDateStr} — {endDateStr}
        </div>

        {/* Recharts Area Chart */}
        <div className="h-[125px] w-full">
          {chartData.length === 0 ? (
            <div className="h-full w-full flex items-center justify-center border border-dashed border-white/10 rounded-xl">
              <p className="text-sm text-[#71717A]">Add some sessions to see your bankroll graph</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height={125}>
              <AreaChart data={chartData} margin={{ top: 5, right: 5, left: 5, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorEarnings" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00A3FF" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#00A3FF" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#27272A" strokeOpacity={0.3} />
                <XAxis
                  dataKey="ts"
                  type="number"
                  domain={['dataMin', 'dataMax']}
                  ticks={xTicks}
                  tickFormatter={(ts: number) => {
                    const d = new Date(ts)
                    return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
                  }}
                  tickLine={false}
                  axisLine={false}
                  height={15}
                  tick={{ fill: '#71717A', fontSize: 10, fontWeight: 600 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={45}
                  tick={{ fill: '#71717A', fontSize: 10, fontWeight: 600 }}
                  tickFormatter={(val: number) => {
                    const dollarVal = val / 100
                    if (dollarVal === 0) return '0'
                    const isNeg = dollarVal < 0
                    const absVal = Math.abs(dollarVal)
                    if (absVal >= 1000) {
                      return `${isNeg ? '-' : ''}$${(absVal / 1000).toFixed(1)}k`
                    }
                    return `${isNeg ? '-' : ''}$${absVal.toFixed(0)}`
                  }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const data = payload[0].payload
                      return (
                        <div className="rounded-lg bg-black/90 p-3 border border-white/10 text-xs shadow-xl">
                          <p className="font-bold text-[#A1A1AA]">{data.date}</p>
                          <p className="text-white mt-1">Bankroll: <span className="font-bold">{formatCurrency(data.earnings)}</span></p>
                          <p className={data.profit >= 0 ? "text-[#4ADE80]" : "text-[#F87171]"}>
                            Session: <span className="font-bold">{data.profit >= 0 ? '+' : ''}{formatCurrency(data.profit)}</span>
                          </p>
                        </div>
                      )
                    }
                    return null
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="earnings"
                  stroke="#00A3FF"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#colorEarnings)"
                />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Quick Date Filter Pills */}
        <div className="flex gap-1.5 pt-1">
          {QUICK_PRESETS_LIST.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setFilters({ ...filters, datePreset: id, ...computePresetDates(id) })}
              className={cn(
                "flex-1 py-1 rounded-lg text-[15px] font-bold transition-all",
                filters.datePreset === id
                  ? "bg-[#00A3FF] text-white"
                  : "bg-[#1C1C24] text-[#71717A] hover:text-white border border-white/5"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Tournament metrics (shown when the filtered set has tournaments) */}
      {filteredTournaments.length > 0 && (
        <div className="rounded-xl bg-[#1C1921] px-3 py-3 border border-white/5 shadow-md flex flex-col gap-2">
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#71717A]">
            TOURNAMENT METRICS
          </p>
          <div className="grid grid-cols-3 gap-2 text-left">
            <div>
              <p className="text-[10px] font-bold text-[#71717A] tracking-wide">ROI</p>
              <p className={`text-sm font-extrabold mt-0.5 ${roi === null ? 'text-white' : roi >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
                }`}>
                {fmtSignedPct(roi)}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-bold text-[#71717A] tracking-wide">ITM</p>
              <p className="text-sm font-extrabold mt-0.5 text-white">{fmtPct(itm)}</p>
            </div>
            <div>
              <p className="text-[10px] font-bold text-[#71717A] tracking-wide">Tournaments</p>
              <p className="text-sm font-extrabold mt-0.5 text-white">{filteredTournaments.length}</p>
            </div>
          </div>
        </div>
      )}

      {/* Profit breakdowns (spec §10) */}
      <ProfitBreakdownCard title="Profit by Venue" groups={byVenue} />
      <ProfitBreakdownCard title="Profit by Game" groups={byGame} />
      <ProfitBreakdownCard title="Profit by Stake" groups={byStake} />
    </div>
  )
}
