import { useState } from 'react'
import { Menu, Clock, Play } from 'lucide-react'
import { useCashSessions } from '@/hooks/useSessions'
import { useTournamentSessions } from '@/hooks/useTournaments'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { deriveGameLabel, sessionProfit, sessionDurationHours } from '@/types'
import type { Session } from '@/types'
import { formatCurrency } from '@/lib/utils'
import { computePresetDates, type DateRangePreset } from './analytics/AnalyticsFilterPanel'
import { SessionListItem } from './sessions/SessionListItem'
import { NewSessionSheet } from './sessions/NewSessionSheet'
import { NewPlayedSessionSheet } from './sessions/NewPlayedSessionSheet'
import { EditSessionSheet } from './sessions/EditSessionSheet'
import { cn } from '@/lib/utils'

// ── Types ──────────────────────────────────────────────────────────────────

type FormatFilter = 'all' | 'cash' | 'tournament'

const FORMAT_PILLS: { id: FormatFilter; label: string }[] = [
  { id: 'all',        label: 'All'  },
  { id: 'cash',       label: 'Cash' },
  { id: 'tournament', label: 'Trny' },
]

const DATE_PILLS: { id: DateRangePreset; label: string }[] = [
  { id: 'all',  label: 'All'  },
  { id: '1d',   label: '1d'   },
  { id: '7d',   label: '7d'   },
  { id: '30d',  label: '30d'  },
  { id: '90d',  label: '90d'  },
  { id: 'ytd',  label: 'YTD'  },
]

// ── Helpers ────────────────────────────────────────────────────────────────

function formatDuration(hours: number): string {
  const h = Math.floor(hours)
  const m = Math.round((hours - h) * 60)
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

const PILL_BASE = "px-3 py-1.5 rounded-xl text-xs font-bold transition-all"
const PILL_ACTIVE = "bg-[#00A3FF] text-white shadow-md"
const PILL_INACTIVE = "text-[#71717A] hover:text-[#A1A1AA]"

// ── Component ──────────────────────────────────────────────────────────────

export function SessionsPage() {
  const [showActiveSheet, setShowActiveSheet]   = useState(false)
  const [showPlayedSheet, setShowPlayedSheet]   = useState(false)
  const [editSession, setEditSession]           = useState<Session | null>(null)

  const [formatFilter, setFormatFilter] = useState<FormatFilter>('all')
  const [datePreset,   setDatePreset]   = useState<DateRangePreset>('all')

  const cashSessions = useCashSessions()
  const tournSessions = useTournamentSessions()
  const venues = useVenues()
  const gameConfigs = useGameConfigs()

  // ── Filtering ────────────────────────────────────────────────────────────

  const allSessions = [...cashSessions, ...tournSessions]
  const finishedSessions = allSessions.filter(s => !!s.endedAt)

  const effectiveDates = datePreset !== 'all' ? computePresetDates(datePreset) : null

  const filteredSessions = finishedSessions
    .filter(s => {
      if (formatFilter === 'cash')       return s.kind === 'cash'
      if (formatFilter === 'tournament') return s.kind === 'tournament'
      return true
    })
    .filter(s => {
      if (!effectiveDates) return true
      const ts = new Date(s.startedAt).getTime()
      if (effectiveDates.startDate) {
        if (ts < new Date(effectiveDates.startDate).getTime()) return false
      }
      if (effectiveDates.endDate) {
        const endOfDay = new Date(effectiveDates.endDate).getTime() + (24 * 60 * 60 * 1000 - 1)
        if (ts > endOfDay) return false
      }
      return true
    })
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())

  // ── Summary stats ────────────────────────────────────────────────────────

  const totalProfit  = filteredSessions.reduce((sum, s) => sum + (sessionProfit(s) ?? 0), 0)
  const totalHours   = filteredSessions.reduce((sum, s) => sum + (sessionDurationHours(s) ?? 0), 0)
  const hourlyRate   = totalHours > 0 ? totalProfit / totalHours : null

  // ── Look-ups ─────────────────────────────────────────────────────────────

  function venueName(id: string) { return venues.find(v => v.id === id)?.name }
  function gameLabel(id: string) {
    const g = gameConfigs.find(c => c.id === id)
    return g ? deriveGameLabel(g) : undefined
  }

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col">

      {/* ── Sticky Header ───────────────────────────────────────────────── */}
      <div className="sticky top-0 z-10 bg-[var(--color-background)] flex flex-col gap-3 px-5 pt-5 pb-3">

        {/* Title row */}
        <div className="flex items-center gap-3">
          <button className="icon-btn text-white hover:bg-white/10">
            <Menu size={24} />
          </button>
          <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
            History
          </h1>
        </div>

        {/* Format pills: All / Cash / Trny */}
        <div className="grid grid-cols-3 gap-1.5 bg-[#1C1C24] p-1 rounded-xl">
          {FORMAT_PILLS.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setFormatFilter(id)}
              className={cn(
                PILL_BASE,
                "text-[15px] rounded-lg py-1.5",
                formatFilter === id ? PILL_ACTIVE : PILL_INACTIVE
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Date range pills: All / 1d / 7d / 30d / 90d / YTD */}
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
          {DATE_PILLS.map(({ id, label }) => (
            <button
              key={id}
              onClick={() => setDatePreset(id)}
              className={cn(
                PILL_BASE,
                "shrink-0",
                datePreset === id ? PILL_ACTIVE : "bg-[#1C1C24] " + PILL_INACTIVE
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Stats summary bar */}
        <div className="flex items-baseline justify-between bg-[#13131A] border border-white/5 rounded-2xl px-4 py-2.5">
          {/* Hourly rate */}
          <div className="flex items-baseline gap-1.5">
            <Clock size={11} className="text-[#71717A] shrink-0 translate-y-[1px]" />
            <span className={cn(
              "text-xs font-bold",
              hourlyRate !== null && hourlyRate >= 0 ? "text-[#4ADE80]" : "text-[#F87171]"
            )}>
              {hourlyRate !== null
                ? `${hourlyRate >= 0 ? '+' : ''}${formatCurrency(hourlyRate)}/hr`
                : '—'}
            </span>
          </div>

          {/* Net profit + count — centre */}
          <span className={cn(
            "text-xs font-extrabold",
            totalProfit >= 0 ? "text-[#4ADE80]" : "text-[#F87171]"
          )}>
            {totalProfit >= 0 ? '+' : ''}{formatCurrency(totalProfit)}
            {' '}
            <span className="text-[#71717A] font-bold">({filteredSessions.length}x)</span>
          </span>

          {/* Total time */}
          <div className="flex items-baseline gap-1">
            <Play size={9} className="text-[#71717A] fill-[#71717A] shrink-0 translate-y-[1px]" />
            <span className="text-xs font-bold text-[#8b92a9]">
              {totalHours > 0 ? formatDuration(totalHours) : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* ── Session list ─────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2.5 px-5 pt-3 pb-6 min-h-[300px]">
        {filteredSessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-12 text-center flex flex-col items-center justify-center gap-2">
            <p className="text-sm font-semibold text-[#71717A]">No sessions found.</p>
            <p className="text-[10px] text-[#52525B]">
              {datePreset !== 'all' || formatFilter !== 'all'
                ? 'Try adjusting the filters above.'
                : 'Log a session to get started.'}
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {filteredSessions.map((s: Session) => (
              <SessionListItem
                key={s.id}
                session={s}
                venueName={venueName(s.venueId)}
                gameLabel={gameLabel(s.gameConfigId)}
                onClick={() => setEditSession(s)}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Sheets ───────────────────────────────────────────────────────── */}
      {showActiveSheet && <NewSessionSheet onClose={() => setShowActiveSheet(false)} />}
      {showPlayedSheet && <NewPlayedSessionSheet onClose={() => setShowPlayedSheet(false)} />}
      {editSession && (
        <EditSessionSheet
          session={editSession}
          venueName={venueName(editSession.venueId)}
          gameLabel={gameLabel(editSession.gameConfigId)}
          onClose={() => setEditSession(null)}
        />
      )}
    </div>
  )
}
