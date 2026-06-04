import { useState } from 'react'
import { ChevronDown, ChevronUp, Menu } from 'lucide-react'
import { useCashSessions } from '@/hooks/useSessions'
import { useTournamentSessions } from '@/hooks/useTournaments'
import { useAllGameConfigs } from '@/hooks/useGameConfigs'
import { useAllVenues } from '@/hooks/useVenues'
import { sessionProfit } from '@/types'
import type { GameConfig, Venue } from '@/types'
import { formatCurrency } from '@/lib/utils'
import {
  tournamentROI,
  tournamentITM,
  profitByVenue,
  profitByGameFamily,
  profitByStake,
} from '@/lib/analytics'
import { StatsCard } from '@/components/StatsCard'
import { ProfitBreakdownCard } from './analytics/ProfitBreakdownCard'
import { SessionFilterBar } from '@/components/SessionFilterBar'
import { useGlobalFilters } from '@/lib/FilterContext'
import { filterSessions } from '@/lib/filterSessions'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'

export function AnalyticsPage() {
  const [chartExpanded, setChartExpanded] = useState(true)
  const { filters } = useGlobalFilters()

  const cashSessions   = useCashSessions()
  const tournSessions  = useTournamentSessions()
  const gameConfigs    = useAllGameConfigs()
  const venues         = useAllVenues()

  // Chart needs chronological order (oldest → newest)
  const filteredSessions = filterSessions(
    [...cashSessions, ...tournSessions],
    filters,
    gameConfigs
  ).sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime())

  // ── Chart data ───────────────────────────────────────────────────────────

  let currentCumulative = 0
  const chartData = filteredSessions.map(s => {
    const profit = sessionProfit(s) ?? 0
    currentCumulative += profit
    const d = new Date(s.startedAt)
    return {
      ts:       d.getTime(),
      // Full date for the tooltip header (always unambiguous)
      date:     d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
      rawDate:  d,
      earnings: currentCumulative,
      profit,
    }
  })

  // X-axis ticks: show month + day for normal ranges; fall back to month + year
  // only when the data spans more than one calendar year (avoids every tick
  // collapsing to an identical "Jan 24" label for same-month data).
  const spansMultipleYears =
    chartData.length > 1 &&
    new Date(chartData[0].ts).getFullYear() !==
      new Date(chartData[chartData.length - 1].ts).getFullYear()

  const formatAxisDate = (ts: number) => {
    const d = new Date(ts)
    return d.toLocaleDateString(
      'en-US',
      spansMultipleYears
        ? { month: 'short', year: '2-digit' }
        : { month: 'short', day: 'numeric' }
    )
  }

  const xTickIndices = (() => {
    const n = chartData.length
    if (n <= 6) return chartData.map((_, i) => i)
    const step = Math.ceil(n / 5)
    const indices: number[] = []
    for (let i = 0; i < n; i += step) indices.push(i)
    if (indices[indices.length - 1] !== n - 1) indices.push(n - 1)
    return indices
  })()
  const xTicks = xTickIndices.map(i => chartData[i]?.ts).filter(Boolean)


  // ── Stats ────────────────────────────────────────────────────────────────

  const configsById = new Map<string, GameConfig>(gameConfigs.map(c => [c.id, c as GameConfig]))
  const venuesById  = new Map<string, Venue>(venues.map(v => [v.id, v as Venue]))

  const byVenue = profitByVenue(filteredSessions, venuesById)
  const byGame  = profitByGameFamily(filteredSessions, configsById)
  const byStake = profitByStake(filteredSessions, configsById)

  // ROI / ITM computed but not yet rendered — deferred to tournament analytics panel (spec §7)
  const _roi = tournamentROI(filteredSessions)
  const _itm = tournamentITM(filteredSessions)
  void _roi; void _itm

  return (
    <div className="flex flex-col">

      {/* ── Sticky header ─────────────────────────────────────────────────── */}
      <div className="sticky top-0 z-10 bg-[var(--color-background)] flex flex-col gap-2 px-3 pt-3 pb-2">

        {/* Title */}
        <div className="flex items-center gap-3">
          <button className="icon-btn text-white hover:bg-white/10">
            <Menu size={24} />
          </button>
          <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
            Poker Bankroll Minder
          </h1>
        </div>

        {/* Filter bar — always visible */}
        <SessionFilterBar />
      </div>

      {/* ── Page body ─────────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2 px-3 pb-4">

        {/* Stats card */}
        <StatsCard sessions={filteredSessions} />

        {/* ── Chart card ─────────────────────────────────────────────────── */}
        <div className="rounded-xl bg-[#13131A] px-3 pt-3 pb-2 border border-white/5 shadow-xl flex flex-col gap-2">

          {/* Header: expand toggle only */}
          <div className="flex justify-end">
            <button
              onClick={() => setChartExpanded(v => !v)}
              className="flex items-center gap-1 text-[#D4D4D8] hover:text-white transition-colors px-2 py-1 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10"
              aria-label={chartExpanded ? 'Collapse chart' : 'Expand chart'}
            >
              <span className="text-[10px] font-bold uppercase tracking-wide">{chartExpanded ? 'Collapse' : 'Expand'}</span>
              {chartExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
            </button>
          </div>

          {/* Chart */}
          <div
            className="w-full transition-all duration-300"
            style={{ height: chartExpanded ? 250 : 125 }}
          >
            {chartData.length === 0 ? (
              <div className="h-full w-full flex items-center justify-center border border-dashed border-white/10 rounded-xl">
                <p className="text-sm text-[#D4D4D8]">Add some sessions to see your bankroll graph</p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 5, right: 5, left: 5, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorEarnings" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor="#00A3FF" stopOpacity={0.4} />
                      <stop offset="95%" stopColor="#00A3FF" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#27272A" strokeOpacity={0.3} />
                  <XAxis
                    dataKey="ts"
                    type="number"
                    domain={['dataMin', 'dataMax']}
                    ticks={xTicks}
                    tickFormatter={formatAxisDate}
                    tickLine={false} axisLine={false} height={15}
                    tick={{ fill: '#71717A', fontSize: 10, fontWeight: 600 }}
                  />
                  <YAxis
                    tickLine={false} axisLine={false} width={45}
                    tick={{ fill: '#71717A', fontSize: 10, fontWeight: 600 }}
                    tickFormatter={(val: number) => {
                      const d = val / 100
                      if (d === 0) return '0'
                      const neg = d < 0, abs = Math.abs(d)
                      const sign = neg ? '-' : ''
                      if (abs >= 1000) return `${sign}$${(abs / 1000).toFixed(1)}k`
                      // For sub-$10 ranges show cents so two nearby ticks don't both
                      // round to the same whole dollar (e.g. $0.50 and $1.40 → "$1"/"$1").
                      if (abs < 10 && !Number.isInteger(abs)) return `${sign}$${abs.toFixed(2)}`
                      return `${sign}$${abs.toFixed(0)}`
                    }}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (active && payload?.length) {
                        const data = payload[0].payload
                        return (
                          <div className="rounded-lg bg-black/90 p-3 border border-white/10 text-xs shadow-xl">
                            <p className="font-bold text-[#A1A1AA]">{data.date}</p>
                            <p className="text-white mt-1">Bankroll: <span className="font-bold">{formatCurrency(data.earnings)}</span></p>
                            <p className={data.profit >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'}>
                              Session: <span className="font-bold">{data.profit >= 0 ? '+' : ''}{formatCurrency(data.profit)}</span>
                            </p>
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                  <Area type="monotone" dataKey="earnings" stroke="#00A3FF" strokeWidth={2.5} fillOpacity={1} fill="url(#colorEarnings)" />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <ProfitBreakdownCard title="Profit by Venue" groups={byVenue} />
        <ProfitBreakdownCard title="Profit by Game"  groups={byGame}  />
        <ProfitBreakdownCard title="Profit by Stake" groups={byStake} />
      </div>
    </div>
  )
}
