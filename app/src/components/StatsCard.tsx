/**
 * StatsCard — shared summary card rendered on both Home and Sessions tabs.
 *
 * Layout:
 *   -$4,374           530 sessions  46% win
 *   $/hr    Avg Buy-in   Time Played
 *   -$0.78  $560.69      232h 15m
 *
 * + filter-summary chip strip when sheet-level filters are active.
 */
import { useMemo } from 'react'
import { sessionProfit, sessionDurationHours } from '@/types'
import type { Session } from '@/types'
import { formatCurrency, formatDuration } from '@/lib/utils'
import { winRate, averageBuyIn } from '@/lib/analytics'
import { useGlobalFilters } from '@/lib/FilterContext'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { cn } from '@/lib/utils'

interface StatsCardProps {
  sessions: Session[]
}

// ── helpers ───────────────────────────────────────────────────────────────────

function fmtPct(frac: number | null) {
  return frac === null ? '—' : `${(frac * 100).toFixed(0)}%`
}

function dateLabel(preset: string, startDate: string, endDate: string): string | null {
  const MAP: Record<string, string> = {
    this_month: 'This month',
    last_month: 'Last month',
    this_year:  'This year',
    last_year:  'Last year',
    '7d':  'Last 7d',
    '30d': 'Last 30d',
    '60d': 'Last 60d',
    '90d': 'Last 90d',
  }
  if (preset === 'all') return null
  if (MAP[preset]) return MAP[preset]
  if (preset === 'custom' && startDate && endDate) {
    const fmt = (s: string) =>
      new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    return `${fmt(startDate)} – ${fmt(endDate)}`
  }
  return null
}

// ── component ──────────────────────────────────────────────────────────────────

export function StatsCard({ sessions }: StatsCardProps) {
  const { filters }  = useGlobalFilters()
  const venues       = useVenues()
  const gameConfigs  = useGameConfigs()

  // ── computed stats ─────────────────────────────────────────────────────────
  const totalProfit  = useMemo(() => sessions.reduce((s, sess) => s + (sessionProfit(sess) ?? 0), 0), [sessions])
  const totalHours   = useMemo(() => sessions.reduce((s, sess) => s + (sessionDurationHours(sess) ?? 0), 0), [sessions])
  const hourlyRate   = totalHours > 0 ? totalProfit / totalHours : null
  const avgBuyIn     = averageBuyIn(sessions)
  const wr           = winRate(sessions)
  const sessionCount = sessions.length
  const isPositive   = totalProfit >= 0

  // ── filter chips ───────────────────────────────────────────────────────────
  const chips = useMemo(() => {
    const result: string[] = []
    const dl = dateLabel(filters.datePreset, filters.startDate, filters.endDate)
    if (dl) result.push(dl)
    if (filters.venueId) {
      const v = venues.find(x => x.id === filters.venueId)
      if (v) result.push(v.name)
    }
    if (filters.stakes) result.push(filters.stakes)
    if (filters.gameConfigId) {
      const g = gameConfigs.find(x => x.id === filters.gameConfigId)
      if (g) result.push(`${g.gameType} ${g.stakes.slice(0, 2).map(s => `$${s}`).join('/')}`)
    }
    return result
  }, [filters, venues, gameConfigs])

  // ── render ─────────────────────────────────────────────────────────────────
  return (
    <div className="rounded-xl bg-[#13131A] border border-white/5 shadow-xl overflow-hidden">
      <div className="px-4 pt-3.5 pb-3 flex flex-col gap-2.5">

        {/* Row 1: P/L (left) · session count + win rate (right) */}
        <div className="flex items-start justify-between gap-2">
          <p className={cn(
            'text-3xl font-extrabold tracking-tight leading-none shrink-0',
            isPositive ? 'text-[#4ADE80]' : 'text-[#F87171]'
          )}>
            {isPositive ? '+' : ''}{formatCurrency(totalProfit)}
          </p>

          <div className="flex items-baseline gap-3 text-right">
            <div className="text-right">
              <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">Sessions</p>
              <p className="text-xs font-extrabold text-white">{sessionCount}</p>
            </div>
            <div className="text-right">
              <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">Win Rate</p>
              <p className="text-xs font-extrabold text-white">{fmtPct(wr)}</p>
            </div>
          </div>
        </div>

        {/* Row 2: $/hr (left) · Avg Buy-in (center) · Time Played (right) */}
        <div className="flex items-start justify-between">
          <div>
            <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">$/hr</p>
            <p className={cn(
              'text-xs font-extrabold mt-0.5',
              hourlyRate !== null && hourlyRate >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
            )}>
              {hourlyRate !== null
                ? `${hourlyRate >= 0 ? '+' : ''}${formatCurrency(hourlyRate)}`
                : '—'}
            </p>
          </div>
          <div className="text-center">
            <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">Avg Buy-in</p>
            <p className="text-xs font-extrabold mt-0.5 text-white">
              {avgBuyIn !== null ? formatCurrency(avgBuyIn) : '—'}
            </p>
          </div>
          <div className="text-right">
            <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">Time Played</p>
            <p className="text-xs font-extrabold mt-0.5 text-white">
              {totalHours > 0 ? formatDuration(totalHours) : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* Filter summary strip */}
      {chips.length > 0 && (
        <div className="border-t border-white/5 px-4 py-2 flex flex-wrap gap-1.5">
          {chips.map(chip => (
            <span
              key={chip}
              className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#00A3FF]/10 text-[#00A3FF] text-[10px] font-bold border border-[#00A3FF]/15"
            >
              {chip}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
