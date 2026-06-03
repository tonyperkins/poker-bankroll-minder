import { useState } from 'react'
import { Menu, Filter } from 'lucide-react'
import { useOpenCashSession } from '@/hooks/useSessions'
import { useCashSessions } from '@/hooks/useSessions'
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
import { ProfitBreakdownCard } from './analytics/ProfitBreakdownCard'
import { ActiveSessionCard } from './sessions/ActiveSessionCard'
import { ActiveTournamentCard } from './sessions/ActiveTournamentCard'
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
import { cn } from '@/lib/utils'

export function AnalyticsPage() {
  const [showFilterBar, setShowFilterBar] = useState(false)
  const { filters, hasActiveFilters, hasAdvanced } = useGlobalFilters()

  const openSession    = useOpenCashSession()
  const openTournament = useOpenTournamentSession()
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
      date:     d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
      rawDate:  d,
      earnings: currentCumulative,
      profit,
    }
  })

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

  const startDateStr = chartData.length > 0
    ? chartData[0].rawDate.toLocaleDateString(undefined, { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '—'
  const endDateStr = chartData.length > 0
    ? chartData[chartData.length - 1].rawDate.toLocaleDateString(undefined, { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '—'

  // ── Stats ────────────────────────────────────────────────────────────────

  const filteredProfit    = filteredSessions.reduce((s, sess) => s + (sessionProfit(sess) ?? 0), 0)
  const filteredHours     = filteredSessions.reduce((s, sess) => s + (sessionDurationHours(sess) ?? 0), 0)
  const filteredHourlyRate = filteredHours > 0 ? filteredProfit / filteredHours : 0

  const configsById = new Map<string, GameConfig>(gameConfigs.map(c => [c.id, c as GameConfig]))
  const venuesById  = new Map<string, Venue>(venues.map(v => [v.id, v as Venue]))

  const filteredWinRate  = winRate(filteredSessions)
  const filteredAvgBuyIn = averageBuyIn(filteredSessions)
  const filteredTournaments = filteredSessions.filter(s => s.kind === 'tournament')
  const roi = tournamentROI(filteredSessions)
  const itm = tournamentITM(filteredSessions)

  const byVenue = profitByVenue(filteredSessions, venuesById)
  const byGame  = profitByGameFamily(filteredSessions, configsById)
  const byStake = profitByStake(filteredSessions, configsById)

  const fmtPct = (frac: number | null) =>
    frac === null ? '—' : `${(frac * 100).toFixed(0)}%`
  const fmtSignedPct = (frac: number | null) =>
    frac === null ? '—' : `${frac >= 0 ? '+' : ''}${(frac * 100).toFixed(0)}%`

  return (
    <div className="flex flex-col">

      {/* ── Sticky header ─────────────────────────────────────────────────── */}
      <div className="sticky top-0 z-10 bg-[var(--color-background)] flex flex-col gap-3 px-4 pt-5 pb-3">

        {/* Title + funnel toggle */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button className="icon-btn text-white hover:bg-white/10">
              <Menu size={24} />
            </button>
            <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
              Poker Bankroll Minder
            </h1>
          </div>
          <button
            onClick={() => setShowFilterBar(v => !v)}
            className={cn(
              'relative p-2 rounded-xl transition-colors',
              showFilterBar || hasActiveFilters
                ? 'text-[#00A3FF] bg-[#00A3FF]/10'
                : 'text-[#71717A] hover:text-[#A1A1AA]'
            )}
          >
            <Filter size={20} />
            {hasActiveFilters && !showFilterBar && (
              <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#00A3FF]" />
            )}
          </button>
        </div>

        {/* Filter bar — toggled by funnel */}
        {showFilterBar && <SessionFilterBar />}
      </div>

      {/* ── Page body ─────────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-3 px-4 pb-6">

        {/* Active session banners */}
        {openSession    && <ActiveSessionCard session={openSession} />}
        {openTournament && <ActiveTournamentCard session={openTournament} />}

        {/* Chart card */}
        <div className="rounded-xl bg-[#13131A] px-3 pt-3 pb-2 border border-white/5 shadow-xl flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <p className={`text-2xl font-extrabold tracking-tight ${filteredProfit >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
              {filteredProfit >= 0 ? '+' : ''}{formatCurrency(filteredProfit)}
            </p>
            <div className="flex gap-3 text-right">
              <div>
                <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">Win Rate</p>
                <p className="text-xs font-extrabold text-white">{fmtPct(filteredWinRate)}</p>
              </div>
              <div>
                <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">/hr</p>
                <p className={`text-xs font-extrabold ${filteredHourlyRate >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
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
                    tickFormatter={(ts: number) => {
                      const d = new Date(ts)
                      return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' })
                    }}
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
                      if (abs >= 1000) return `${neg ? '-' : ''}$${(abs / 1000).toFixed(1)}k`
                      return `${neg ? '-' : ''}$${abs.toFixed(0)}`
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

        {/* Tournament metrics */}
        {filteredTournaments.length > 0 && (
          <div className="rounded-xl bg-[#1C1921] px-3 py-3 border border-white/5 shadow-md flex flex-col gap-2">
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#71717A]">TOURNAMENT METRICS</p>
            <div className="grid grid-cols-3 gap-2 text-left">
              <div>
                <p className="text-[10px] font-bold text-[#71717A] tracking-wide">ROI</p>
                <p className={`text-sm font-extrabold mt-0.5 ${roi === null ? 'text-white' : roi >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'}`}>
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

        <ProfitBreakdownCard title="Profit by Venue" groups={byVenue} />
        <ProfitBreakdownCard title="Profit by Game"  groups={byGame}  />
        <ProfitBreakdownCard title="Profit by Stake" groups={byStake} />
      </div>
    </div>
  )
}
