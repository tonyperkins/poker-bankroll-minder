import { useSyncStatus } from '@/lib/SyncContext'
import { useState } from 'react'
import { useCashSessions, useOpenCashSession } from '@/hooks/useSessions'
import { useTournamentSessions, useOpenTournamentSession } from '@/hooks/useTournaments'
import { useAllVenues } from '@/hooks/useVenues'
import { useAllGameConfigs } from '@/hooks/useGameConfigs'
import { deriveGameLabel } from '@/types'
import type { Session } from '@/types'
import { useGlobalFilters } from '@/lib/FilterContext'
import { filterSessions } from '@/lib/filterSessions'
import { SessionFilterBar } from '@/components/SessionFilterBar'
import { StatsCard } from '@/components/StatsCard'
import { ActiveSessionCard } from './sessions/ActiveSessionCard'
import { ActiveTournamentCard } from './sessions/ActiveTournamentCard'
import { SessionListItem } from './sessions/SessionListItem'
import { EditSessionSheet } from './sessions/EditSessionSheet'

export function SessionsPage() {
  const [editSession, setEditSession] = useState<Session | null>(null)

  const { dirtyCount, state } = useSyncStatus()
  const { filters, hasActiveFilters } = useGlobalFilters()
  const openSession  = useOpenCashSession()
  const openTournament = useOpenTournamentSession()
  const cashSessions  = useCashSessions()
  const tournSessions = useTournamentSessions()
  const venues        = useAllVenues()
  const gameConfigs   = useAllGameConfigs()

  // Filtered + newest-first
  const filteredSessions = filterSessions(
    [...cashSessions, ...tournSessions],
    filters,
    gameConfigs
  ).sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())


  function venueName(id: string) { return venues.find(v => v.id === id)?.name }
  function gameLabel(id: string) {
    const g = gameConfigs.find(c => c.id === id)
    return g ? deriveGameLabel(g) : undefined
  }

  return (
    <div className="flex flex-col">

      {/* ── Sticky Header ───────────────────────────────────────────────── */}
      <div className="sticky top-0 z-10 bg-[var(--color-background)] flex flex-col gap-2 px-3 pt-3 pb-2">

        {/* Filter bar — always visible */}
        <SessionFilterBar />

        {/* Stats card — shared with Home tab */}
        <StatsCard sessions={filteredSessions} />
      </div>

      {/* ── Session list ─────────────────────────────────────────────────── */}
      <div className="flex flex-col gap-2 px-3 pt-2 pb-4 min-h-[300px]">
        {dirtyCount > 0 && (
          <p role="status" className="text-xs text-[var(--color-text-muted)]">
            Saved on this device · {dirtyCount} pending{state === 'error' && ' · Retry in Account'}
          </p>
        )}
        {/* Live session banner — shown at top when a session is active */}
        {openSession    && <ActiveSessionCard session={openSession} />}
        {openTournament && <ActiveTournamentCard session={openTournament} />}
        {filteredSessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-12 text-center flex flex-col items-center justify-center gap-2">
            <p className="text-sm font-semibold text-[#D4D4D8]">No sessions found.</p>
            <p className="text-[10px] text-[#A1A1AA]">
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
