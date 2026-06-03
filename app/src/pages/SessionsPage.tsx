import { useState } from 'react'
import { Menu, Filter, Clock, Play } from 'lucide-react'
import { useCashSessions } from '@/hooks/useSessions'
import { useTournamentSessions } from '@/hooks/useTournaments'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { deriveGameLabel, sessionProfit, sessionDurationHours } from '@/types'
import type { Session } from '@/types'
import { formatCurrency, formatDuration } from '@/lib/utils'
import { useGlobalFilters } from '@/lib/FilterContext'
import { filterSessions } from '@/lib/filterSessions'
import { SessionFilterBar } from '@/components/SessionFilterBar'
import { SessionListItem } from './sessions/SessionListItem'
import { NewSessionSheet } from './sessions/NewSessionSheet'
import { NewPlayedSessionSheet } from './sessions/NewPlayedSessionSheet'
import { EditSessionSheet } from './sessions/EditSessionSheet'
import { cn } from '@/lib/utils'

export function SessionsPage() {
  const [showActiveSheet, setShowActiveSheet] = useState(false)
  const [showPlayedSheet, setShowPlayedSheet] = useState(false)
  const [editSession,     setEditSession]     = useState<Session | null>(null)
  const [showFilterBar,   setShowFilterBar]   = useState(false)

  const { filters, hasActiveFilters } = useGlobalFilters()
  const cashSessions  = useCashSessions()
  const tournSessions = useTournamentSessions()
  const venues        = useVenues()
  const gameConfigs   = useGameConfigs()

  // Filtered + newest-first
  const filteredSessions = filterSessions(
    [...cashSessions, ...tournSessions],
    filters,
    gameConfigs
  ).sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())

  // Summary stats
  const totalProfit = filteredSessions.reduce((s, sess) => s + (sessionProfit(sess) ?? 0), 0)
  const totalHours  = filteredSessions.reduce((s, sess) => s + (sessionDurationHours(sess) ?? 0), 0)
  const hourlyRate  = totalHours > 0 ? totalProfit / totalHours : null

  function venueName(id: string) { return venues.find(v => v.id === id)?.name }
  function gameLabel(id: string) {
    const g = gameConfigs.find(c => c.id === id)
    return g ? deriveGameLabel(g) : undefined
  }

  return (
    <div className="flex flex-col">

      {/* ── Sticky Header ───────────────────────────────────────────────── */}
      <div className="sticky top-0 z-10 bg-[var(--color-background)] flex flex-col gap-3 px-4 pt-5 pb-3">

        {/* Title + funnel toggle */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button className="icon-btn text-white hover:bg-white/10">
              <Menu size={24} />
            </button>
            <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
              History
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

        {/* Stats summary bar — always visible */}
        <div className="flex items-baseline justify-between bg-[#13131A] border border-white/5 rounded-2xl px-4 py-2.5">
          <div className="flex items-baseline gap-1.5">
            <Clock size={11} className="text-[#71717A] shrink-0 translate-y-[1px]" />
            <span className={cn(
              'text-xs font-bold',
              hourlyRate !== null && hourlyRate >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]'
            )}>
              {hourlyRate !== null
                ? `${hourlyRate >= 0 ? '+' : ''}${formatCurrency(hourlyRate)}/hr`
                : '—'}
            </span>
          </div>

          <span className={cn('text-xs font-extrabold', totalProfit >= 0 ? 'text-[#4ADE80]' : 'text-[#F87171]')}>
            {totalProfit >= 0 ? '+' : ''}{formatCurrency(totalProfit)}
            {' '}<span className="text-[#71717A] font-bold">({filteredSessions.length}x)</span>
          </span>

          <div className="flex items-baseline gap-1">
            <Play size={9} className="text-[#71717A] fill-[#71717A] shrink-0 translate-y-[1px]" />
            <span className="text-xs font-bold text-[#8b92a9]">
              {totalHours > 0 ? formatDuration(totalHours) : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* ── Session list ─────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2.5 px-4 pt-3 pb-6 min-h-[300px]">
        {filteredSessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-12 text-center flex flex-col items-center justify-center gap-2">
            <p className="text-sm font-semibold text-[#71717A]">No sessions found.</p>
            <p className="text-[10px] text-[#52525B]">
              {hasActiveFilters ? 'Try adjusting the filters above.' : 'Log a session to get started.'}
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
