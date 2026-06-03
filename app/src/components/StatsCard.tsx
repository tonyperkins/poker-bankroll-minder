/**
 * StatsCard — shared summary card rendered on both Home and Sessions tabs.
 *
 * Shows: Total P/L · Sessions · Time played · Avg buy-in · $/hr · Win rate
 * + a filter-summary strip when date/venue/stakes/game-type filters are active.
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

// ── helpers ──────────────────────────────────────────────────────────────────

function fmtPct(frac: number | null) {
  return frac === null ? '—' : `${(frac * 100).toFixed(0)}%`
}

/** Build a human-readable label for the active date preset or custom range. */
function dateLabel(
  preset: string,
  startDate: string,
  endDate: string,
): string | null {
  if (preset === 'all') return null
  if (preset === 'this_month') return 'This month'
  if (preset === 'last_month') return 'Last month'
  if (preset === 'this_year')  return 'This year'
  if (preset === 'last_year')  return 'Last year'
  if (preset === '7d')  return 'Last 7d'
  if (preset === '30d') return 'Last 30d'
  if (preset === '60d') return 'Last 60d'
  if (preset === '90d') return 'Last 90d'
  if (preset === 'custom' && startDate && endDate) {
    const fmt = (s: string) =>
      new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
    return `${fmt(startDate)} – ${fmt(endDate)}`
  }
  return null
}

// ── component ─────────────────────────────────────────────────────────────────

export function StatsCard({ sessions }: StatsCardProps) {
  const { filters } = useGlobalFilters()
  const venues      = useVenues()
  const gameConfigs = useGameConfigs()

  // ── computed stats ──────────────────────────────────────────────────────────
  const totalProfit  = useMemo(() => sessions.reduce((s, sess) => s + (sessionProfit(sess) ?? 0), 0), [sessions])
  const totalHours   = useMemo(() => sessions.reduce((s, sess) => s + (sessionDurationHours(sess) ?? 0), 0), [sessions])
  const hourlyRate   = totalHours > 0 ? totalProfit / totalHours : null
  const avgBuyIn     = averageBuyIn(sessions)
  const wr           = winRate(sessions)
  const sessionCount = sessions.length

  const isPositive   = totalProfit >= 0

  // ── filter summary chips ────────────────────────────────────────────────────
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
      if (g) result.push(`${g.gameType} ${g.stakes.slice(0,2).map(s=>`$${s}`).join('/')}`)
    }
    return result
  }, [filters, venues, gameConfigs])

  // ── stat rows ───────────────────────────────────────────────────────────────
  const row1 = [
    {
      label: '$/hr',
      value: hourlyRate !== null
        ? `${hourlyRate >= 0 ? '+' : ''}${formatCurrency(hourlyRate)}`
        : '—',
      colored: true,
      positive: hourlyRate !== null && hourlyRate >= 0,
    },
    {
      label: 'Win Rate',
      value: fmtPct(wr),
      colored: false,
    },
    {
      label: 'Avg Buy-in',
      value: avgBuyIn !== null ? formatCurrency(avgBuyIn) : '—',
      colored: false,
    },
  ] as const

  const row2 = [
    {
      label: 'Sessions',
      value: String(sessionCount),
      colored: false,
    },
    {
      label: 'Time Played',
      value: totalHours > 0 ? formatDuration(totalHours) : '—',
      colored: false,
    },
  ] as const

  // ── render ──────────────────────────────────────────────────────────────────
  return (
    <div className="rounded-xl bg-[#13131A] border border-white/5 shadow-xl overflow-hidden">

      {/* ── Main stats area ───────────────────────────────────────────────── */}
      <div className="px-4 pt-3.5 pb-3 flex flex-col gap-3">

        {/* P/L — big hero number */}
        <p className={cn(
          'text-3xl font-extrabold tracking-tight leading-none',
          isPositive ? 'text-[#4ADE80]' : 'text-[#F87171]'
        )}>
          {isPositive ? '+' : ''}{formatCurrency(totalProfit)}
        </p>

        {/* Row 1: $/hr | Win Rate | Avg Buy-in */}
        <div className="grid grid-cols-3 gap-2">
          {row1.map(({ label, value, colored, positive }) => (
            <div key={label}>
              <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">{label}</p>
              <p className={cn(
                'text-xs font-extrabold mt-0.5',
                colored
                  ? ((positive as boolean) ? 'text-[#4ADE80]' : 'text-[#F87171]')
                  : 'text-white'
              )}>{value}</p>
            </div>
          ))}
        </div>

        {/* Row 2: Sessions | Time Played */}
        <div className="grid grid-cols-2 gap-2">
          {row2.map(({ label, value }) => (
            <div key={label}>
              <p className="text-[9px] font-bold text-[#71717A] uppercase tracking-wide">{label}</p>
              <p className="text-xs font-extrabold mt-0.5 text-white">{value}</p>
            </div>
          ))}
        </div>
      </div>

      {/* ── Filter summary strip ──────────────────────────────────────────── */}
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
