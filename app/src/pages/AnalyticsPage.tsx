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
  bbPerHour,
  tournamentROI,
  tournamentITM,
  profitByVenue,
  profitByGameFamily,
  profitByStake,
} from '@/lib/analytics'
import { AnalyticsFilterPanel, type FilterState } from './analytics/AnalyticsFilterPanel'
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

type FilterSegment = 'all' | 'tournament' | 'cashgame' | 'online'

export function AnalyticsPage() {
  const [segment, setSegment] = useState<FilterSegment>('all')
  const [showFilters, setShowFilters] = useState(false)
  const gameConfigs = useAllGameConfigs()
  const venues = useAllVenues()

  const [filters, setFilters] = useState<FilterState>({
    datePreset: 'all',
    startDate: '',
    endDate: '',
    venueId: '',
    gameConfigId: '',
    stakes: '',
  })

  const openSession = useOpenCashSession()
  const openTournament = useOpenTournamentSession()
  const cashSessions = useCashSessions()
  const tournSessions = useTournamentSessions()
  
  // Combine, filter, and sort both session types chronologically
  const allSessions = [...cashSessions, ...tournSessions]
  const finishedSessions = allSessions.filter(s => !!s.endedAt)

  const filteredSessions = finishedSessions
    .filter(s => {
      // 1. Segment Tabs filter
      if (segment === 'tournament') return s.kind === 'tournament'
      if (segment === 'cashgame') return s.kind === 'cash'
      return true
    })
    .filter(s => {
      // 2. Custom Date Range Filters
      if (filters.startDate) {
        const start = new Date(filters.startDate).getTime()
        const current = new Date(s.startedAt).getTime()
        if (current < start) return false
      }
      if (filters.endDate) {
        const end = new Date(filters.endDate).getTime() + (24 * 60 * 60 * 1000 - 1) // include end day
        const current = new Date(s.startedAt).getTime()
        if (current > end) return false
      }

      // 3. Location/Venue Filter
      if (filters.venueId && s.venueId !== filters.venueId) {
        return false
      }

      // 4. Game Config ID Filter
      if (filters.gameConfigId && s.gameConfigId !== filters.gameConfigId) {
        return false
      }

      // 5. Stakes Filter (blinds match)
      if (filters.stakes) {
        const config = gameConfigs.find(c => c.id === s.gameConfigId)
        if (!config) return false
        const currentStakesLabel = `$${config.stakes[0]}/$${config.stakes[1]}`
        if (currentStakesLabel !== filters.stakes) {
          return false
        }
      }

      return true
    })
    .sort((a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime())

  // Generate running bankroll data points
  let currentCumulative = 0
  const chartData = filteredSessions.map(s => {
    const profit = sessionProfit(s) ?? 0
    currentCumulative += profit
    return {
      date: new Date(s.startedAt).toLocaleDateString(undefined, { month: '2-digit', day: '2-digit', year: '2-digit' }),
      rawDate: new Date(s.startedAt),
      earnings: currentCumulative,
      profit,
    }
  })

  // Date Range labels
  const startDateStr = chartData.length > 0 
    ? chartData[0].rawDate.toLocaleDateString(undefined, { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '—'
  const endDateStr = chartData.length > 0 
    ? chartData[chartData.length - 1].rawDate.toLocaleDateString(undefined, { month: '2-digit', day: '2-digit', year: 'numeric' })
    : '—'

  // Calculations for dashboard lifetime stats
  const lifetimeProfit = finishedSessions.reduce((sum, s) => {
    const p = sessionProfit(s)
    return sum + (p ?? 0)
  }, 0)

  const totalHours = finishedSessions.reduce((sum, s) => {
    const d = sessionDurationHours(s)
    return sum + (d ?? 0)
  }, 0)

  const hourlyRate = totalHours > 0 ? lifetimeProfit / totalHours : 0

  const totalBuyIns = finishedSessions.reduce((sum, s) => {
    const b = s.kind === 'cash'
      ? s.buyIns.reduce((acc, curr) => acc + curr.amount, 0)
      : s.entries.reduce((acc, curr) => acc + curr.amount, 0)
    return sum + b
  }, 0)

  // Calculations for filtered stats (graph-specific)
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
  const filteredBbPerHour = bbPerHour(filteredSessions, configsById)

  const filteredTournaments = filteredSessions.filter((s) => s.kind === 'tournament')
  const roi = tournamentROI(filteredSessions)
  const itm = tournamentITM(filteredSessions)

  const byVenue = profitByVenue(filteredSessions, venuesById)
  const byGame = profitByGameFamily(filteredSessions, configsById)
  const byStake = profitByStake(filteredSessions, configsById)

  const fmtPct = (frac: number | null) => (frac === null ? '—' : `${(frac * 100).toFixed(0)}%`)
  const fmtSignedPct = (frac: number | null) =>
    frac === null ? '—' : `${frac >= 0 ? '+' : ''}${(frac * 100).toFixed(0)}%`
  const fmtBb = (bb: number | null) => (bb === null ? '—' : `${bb >= 0 ? '+' : ''}${bb.toFixed(1)} BB/hr`)

  const hasActiveFilters = filters.datePreset !== 'all' || !!filters.venueId || !!filters.gameConfigId || !!filters.stakes

  return (
    <div className="flex flex-col gap-6 p-5">
      {/* Target App Header */}
      <div className="flex items-center justify-between mt-1">
        <div className="flex items-center gap-3">
          <button className="icon-btn text-white hover:bg-white/10">
            <Menu size={24} />
          </button>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
              Poker Bankroll Tracker
            </h1>
            <p className="text-[10px] font-semibold text-[#A1A1AA]">
              Pro Edition <span className="mx-1">·</span> Real-Time Stats
            </p>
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

      {/* Target Stats KPI Panel */}
      <div className="rounded-2xl bg-[#1C1921] p-5 border border-white/5 shadow-md flex flex-col gap-4">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#71717A]">
            LIFETIME NET PROFIT
          </p>
          <p className={`text-3xl font-extrabold tracking-tight mt-1 ${
            lifetimeProfit >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
          }`}>
            {lifetimeProfit >= 0 ? '+' : ''}{formatCurrency(lifetimeProfit)}
          </p>
        </div>

        <div className="h-px bg-white/5" />

        <div className="grid grid-cols-2 gap-2 text-left">
          <div>
            <p className="text-[10px] font-bold text-[#71717A] tracking-wide">Session Count</p>
            <p className="text-sm font-extrabold mt-0.5 text-white">
              {finishedSessions.length}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-[#71717A] tracking-wide">Hourly Rate</p>
            <p className={`text-sm font-extrabold mt-0.5 ${
              hourlyRate >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
            }`}>
              {hourlyRate >= 0 ? '+' : ''}{formatCurrency(hourlyRate)}/hr
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-[#71717A] tracking-wide">Total Hours</p>
            <p className="text-sm font-extrabold mt-0.5 text-white">
              {totalHours.toFixed(1)} hrs
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-[#71717A] tracking-wide">Total Buy-Ins</p>
            <p className="text-sm font-extrabold mt-0.5 text-white">
              {formatCurrency(totalBuyIns)}
            </p>
          </div>
        </div>
      </div>

      {/* Main Total Earnings Chart Card */}
      <div className="rounded-2xl bg-[#13131A] p-5 border border-white/5 shadow-xl flex flex-col gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-wide">Total Earnings Graph</h2>
          <div className="text-[10px] font-semibold text-[#71717A] mt-1 flex flex-col gap-0.5">
            <p>Start {startDateStr} · End {endDateStr}</p>
          </div>
        </div>

        <div className="h-px bg-white/5" />

        {/* Recharts Area Chart */}
        <div className="h-56 w-full mt-1">
          {chartData.length === 0 ? (
            <div className="h-full w-full flex items-center justify-center border border-dashed border-white/10 rounded-xl">
              <p className="text-sm text-[#71717A]">Add some sessions to see your bankroll graph</p>
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 5, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorEarnings" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#00A3FF" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#00A3FF" stopOpacity={0.0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#27272A" strokeOpacity={0.3} />
                <XAxis 
                  dataKey="date" 
                  tickLine={false} 
                  axisLine={false}
                  tick={{ fill: '#71717A', fontSize: 10, fontWeight: 600 }}
                />
                <YAxis 
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: '#71717A', fontSize: 10, fontWeight: 600 }}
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

        {/* Segment Selectors */}
        <div className="grid grid-cols-4 gap-1.5 bg-[#1C1C24] p-1 rounded-xl">
          {(['all', 'tournament', 'cashgame', 'online'] as FilterSegment[]).map((seg) => (
            <button
              key={seg}
              onClick={() => setSegment(seg)}
              className={cn(
                "rounded-lg py-1.5 text-center text-[10px] font-bold capitalize transition-all",
                segment === seg 
                  ? "bg-[#00A3FF] text-white shadow-md scale-[1.02]" 
                  : "text-[#71717A] hover:text-[#A1A1AA]"
              )}
            >
              {seg}
            </button>
          ))}
        </div>
      </div>

      {/* Filtered Stats Section */}
      <div className="rounded-2xl bg-[#1C1921] p-5 border border-white/5 shadow-md flex flex-col gap-4">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#71717A]">
            FILTERED STATS
          </p>
          <p className={`text-2xl font-extrabold tracking-tight mt-1 ${
            filteredProfit >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
          }`}>
            {filteredProfit >= 0 ? '+' : ''}{formatCurrency(filteredProfit)}
          </p>
        </div>

        <div className="h-px bg-white/5" />

        <div className="grid grid-cols-2 gap-2 text-left">
          <div>
            <p className="text-[10px] font-bold text-[#71717A] tracking-wide">Sessions</p>
            <p className="text-sm font-extrabold mt-0.5 text-white">
              {filteredSessions.length}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-[#71717A] tracking-wide">Hourly Rate</p>
            <p className={`text-sm font-extrabold mt-0.5 ${
              filteredHourlyRate >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
            }`}>
              {filteredHourlyRate >= 0 ? '+' : ''}{formatCurrency(filteredHourlyRate)}/hr
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-[#71717A] tracking-wide">Total Hours</p>
            <p className="text-sm font-extrabold mt-0.5 text-white">
              {filteredHours.toFixed(1)} hrs
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-[#71717A] tracking-wide">Win Rate</p>
            <p className="text-sm font-extrabold mt-0.5 text-white">{fmtPct(filteredWinRate)}</p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-[#71717A] tracking-wide">Avg Buy-in</p>
            <p className="text-sm font-extrabold mt-0.5 text-white">
              {filteredAvgBuyIn === null ? '—' : formatCurrency(filteredAvgBuyIn)}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-bold text-[#71717A] tracking-wide">BB / Hour</p>
            <p className={`text-sm font-extrabold mt-0.5 ${
              filteredBbPerHour === null ? 'text-white' : filteredBbPerHour >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
            }`}>
              {fmtBb(filteredBbPerHour)}
            </p>
          </div>
        </div>
      </div>

      {/* Tournament metrics (shown when the filtered set has tournaments) */}
      {filteredTournaments.length > 0 && (
        <div className="rounded-2xl bg-[#1C1921] p-5 border border-white/5 shadow-md flex flex-col gap-4">
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#71717A]">
            TOURNAMENT METRICS
          </p>
          <div className="grid grid-cols-3 gap-2 text-left">
            <div>
              <p className="text-[10px] font-bold text-[#71717A] tracking-wide">ROI</p>
              <p className={`text-sm font-extrabold mt-0.5 ${
                roi === null ? 'text-white' : roi >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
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
