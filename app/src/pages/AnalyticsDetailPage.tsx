import { ArrowLeft } from 'lucide-react'
import { useCashSessions } from '@/hooks/useSessions'
import { useTournamentSessions } from '@/hooks/useTournaments'
import { useAllGameConfigs } from '@/hooks/useGameConfigs'
import { useAllVenues } from '@/hooks/useVenues'
import type { GameConfig, Venue } from '@/types'
import {
  tournamentROI,
  tournamentITM,
  profitByVenue,
  profitByGameFamily,
  profitByStake,
} from '@/lib/analytics'
import { ProfitBreakdownCard } from './analytics/ProfitBreakdownCard'
import { SessionFilterBar } from '@/components/SessionFilterBar'
import { StatsCard } from '@/components/StatsCard'
import { useGlobalFilters } from '@/lib/FilterContext'
import { filterSessions } from '@/lib/filterSessions'

interface AnalyticsDetailPageProps {
  onClose: () => void
}

export function AnalyticsDetailPage({ onClose }: AnalyticsDetailPageProps) {
  const { filters } = useGlobalFilters()
  const cashSessions  = useCashSessions()
  const tournSessions = useTournamentSessions()
  const gameConfigs   = useAllGameConfigs()
  const venues        = useAllVenues()

  const filteredSessions = filterSessions(
    [...cashSessions, ...tournSessions],
    filters,
    gameConfigs
  ).sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())

  const configsById = new Map<string, GameConfig>(gameConfigs.map(c => [c.id, c as GameConfig]))
  const venuesById  = new Map<string, Venue>(venues.map(v => [v.id, v as Venue]))

  const byVenue = profitByVenue(filteredSessions, venuesById)
  const byGame  = profitByGameFamily(filteredSessions, configsById)
  const byStake = profitByStake(filteredSessions, configsById)

  // Computed but reserved for future tournament analytics panel (spec §7)
  const _roi = tournamentROI(filteredSessions)
  const _itm = tournamentITM(filteredSessions)
  void _roi; void _itm

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[var(--color-background)] animate-in slide-in-from-right duration-200">

      {/* Header */}
      <div className="flex items-center gap-3 px-4 pt-4 pb-3 border-b border-white/5 bg-[var(--color-background)] sticky top-0 z-10">
        <button
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-[#D4D4D8] transition-colors"
          aria-label="Back"
        >
          <ArrowLeft size={18} />
        </button>
        <div>
          <h1 className="text-base font-bold text-white leading-tight tracking-tight">Analytics</h1>
          <p className="text-[10px] font-semibold text-[#A1A1AA] uppercase tracking-widest">Profit breakdowns</p>
        </div>
      </div>

      {/* Filter bar */}
      <div className="px-3 pt-3 pb-1 sticky top-[61px] z-10 bg-[var(--color-background)]">
        <SessionFilterBar />
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto pb-6">
        <div className="flex flex-col gap-3 px-3 pt-3">
          <StatsCard sessions={filteredSessions} />
          <ProfitBreakdownCard title="Profit by Venue" groups={byVenue} />
          <ProfitBreakdownCard title="Profit by Game"  groups={byGame}  />
          <ProfitBreakdownCard title="Profit by Stake" groups={byStake} />
        </div>
      </div>
    </div>
  )
}
