import { useState, useRef } from 'react'
import { Menu, Filter, X, ChevronLeft, ChevronRight } from 'lucide-react'
import { useCashSessions } from '@/hooks/useSessions'
import { useTournamentSessions } from '@/hooks/useTournaments'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { deriveGameLabel, sessionProfit } from '@/types'
import type { Session } from '@/types'
import { formatCurrency } from '@/lib/utils'
import { SessionListItem } from './sessions/SessionListItem'
import { NewSessionSheet } from './sessions/NewSessionSheet'
import { NewPlayedSessionSheet } from './sessions/NewPlayedSessionSheet'
import { EditSessionSheet } from './sessions/EditSessionSheet'
import { cn } from '@/lib/utils'

export function SessionsPage() {
  const [showActiveSheet, setShowActiveSheet] = useState(false)
  const [showPlayedSheet, setShowPlayedSheet] = useState(false)
  const [editSession, setEditSession] = useState<Session | null>(null)
  
  // Filter panel state (venue / game format)
  const [showFilters, setShowFilters] = useState(false)
  const [venueFilter, setVenueFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | 'cash' | 'tournament'>('all')

  const cashSessions = useCashSessions()
  const tournSessions = useTournamentSessions()

  const allSessions = [...cashSessions, ...tournSessions]
  const finishedSessions = allSessions.filter(s => !!s.endedAt)

  // 1. First, group the finished sessions by month (YYYY-MM format)
  const monthGroups = finishedSessions.reduce<Record<string, Session[]>>((acc, s) => {
    const d = new Date(s.startedAt)
    const yearMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    if (!acc[yearMonth]) acc[yearMonth] = []
    acc[yearMonth].push(s)
    return acc
  }, {})

  // Get sorted list of YYYY-MM keys descending (latest first)
  const sortedMonths = Object.keys(monthGroups).sort((a, b) => b.localeCompare(a))
  
  // Default active month index to 0 (latest month) or current month if empty
  const [activeMonthIdx, setActiveMonthIndex] = useState(0)

  // Fallback if no months exist
  const activeMonthKey = sortedMonths[activeMonthIdx] || null

  // Function to format "YYYY-MM" to readable "October 2024"
  function formatMonthHeader(ym: string | null) {
    if (!ym) return 'No Sessions'
    const [y, m] = ym.split('-')
    const date = new Date(parseInt(y), parseInt(m) - 1, 1)
    return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  }

  // Swipe gesture reference and handlers
  const touchStart = useRef<number | null>(null)
  const touchEnd = useRef<number | null>(null)

  function handleTouchStart(e: React.TouchEvent) {
    touchStart.current = e.targetTouches[0].clientX
  }

  function handleTouchMove(e: React.TouchEvent) {
    touchEnd.current = e.targetTouches[0].clientX
  }

  function handleTouchEnd() {
    if (!touchStart.current || !touchEnd.current) return
    const diff = touchStart.current - touchEnd.current
    const threshold = 50 // minimum distance to trigger swipe

    if (diff > threshold) {
      // Swiped Left -> Next Month (Older)
      if (activeMonthIdx < sortedMonths.length - 1) {
        setActiveMonthIndex(activeMonthIdx + 1)
      }
    } else if (diff < -threshold) {
      // Swiped Right -> Previous Month (Newer)
      if (activeMonthIdx > 0) {
        setActiveMonthIndex(activeMonthIdx - 1)
      }
    }
    touchStart.current = null
    touchEnd.current = null
  }

  // Navigate months via inline controls
  function handlePrevMonth() {
    if (activeMonthIdx < sortedMonths.length - 1) {
      setActiveMonthIndex(activeMonthIdx + 1)
    }
  }

  function handleNextMonth() {
    if (activeMonthIdx > 0) {
      setActiveMonthIndex(activeMonthIdx - 1)
    }
  }

  // Get sessions for active month
  const activeMonthSessions = activeMonthKey ? monthGroups[activeMonthKey] : []

  // Apply filters (Venue and Game Format) to the selected month's sessions
  const filteredSessions = activeMonthSessions
    .filter(s => {
      if (venueFilter && s.venueId !== venueFilter) return false
      if (typeFilter !== 'all' && s.kind !== typeFilter) return false
      return true
    })
    .sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime())

  // Calculate stats for the currently selected month
  const monthProfit = filteredSessions.reduce((sum, s) => sum + (sessionProfit(s) ?? 0), 0)

  const venues = useVenues()
  const gameConfigs = useGameConfigs()

  function venueName(id: string) { return venues.find(v => v.id === id)?.name }
  function gameLabel(id: string) {
    const g = gameConfigs.find(c => c.id === id)
    return g ? deriveGameLabel(g) : undefined
  }

  const hasActiveFilters = venueFilter !== '' || typeFilter !== 'all'

  return (
    <div className="flex flex-col gap-6 p-5">
      {/* Page Header */}
      <div className="flex items-center justify-between mt-1">
        <div className="flex items-center gap-3">
          <button className="icon-btn text-white hover:bg-white/10">
            <Menu size={24} />
          </button>
          <h1 className="text-xl font-bold tracking-tight text-white leading-tight">
            Sessions History
          </h1>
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

      {/* Filters Overlay panel */}
      {showFilters && (
        <div className="rounded-2xl border border-white/5 bg-[#13131A] p-5 shadow-xl flex flex-col gap-4 animate-in slide-in-from-top-4 duration-200">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              Filter List
            </h3>
            <button 
              onClick={() => setShowFilters(false)}
              className="text-[#71717A] hover:text-white"
            >
              <X size={16} />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {/* Filter by Venue */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Venue</label>
              <select
                value={venueFilter}
                onChange={e => setVenueFilter(e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              >
                <option value="">All Venues</option>
                {venues.map(v => (
                  <option key={v.id} value={v.id}>{v.name}</option>
                ))}
              </select>
            </div>

            {/* Filter by Type */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Format</label>
              <select
                value={typeFilter}
                onChange={e => setTypeFilter(e.target.value as 'all' | 'cash' | 'tournament')}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              >
                <option value="all">All</option>
                <option value="cash">Cash Games</option>
                <option value="tournament">Tournaments</option>
              </select>
            </div>
          </div>

          <div className="flex justify-end mt-1">
            <button
              onClick={() => {
                setVenueFilter('')
                setTypeFilter('all')
              }}
              className="text-xs font-bold text-[#71717A] hover:text-white transition-colors"
            >
              Reset Filters
            </button>
          </div>
        </div>
      )}

      {/* Month Navigator Controls */}
      <div className="flex items-center justify-between bg-[#13131A] border border-white/5 p-4 rounded-2xl shadow-sm">
        <button
          onClick={handlePrevMonth}
          disabled={activeMonthIdx >= sortedMonths.length - 1}
          className="p-2 rounded-xl text-[#71717A] hover:text-white bg-[#1C1C24] disabled:opacity-30 disabled:hover:text-[#71717A] transition-colors"
        >
          <ChevronLeft size={20} />
        </button>

        <div className="text-center">
          <p className="text-sm font-black text-white tracking-wide">
            {formatMonthHeader(activeMonthKey)}
          </p>
          {activeMonthKey && (
            <p className={cn(
              "text-xs font-bold mt-0.5",
              monthProfit >= 0 ? "text-[#4ADE80]" : "text-[#F87171]"
            )}>
              {monthProfit >= 0 ? '+' : ''}{formatCurrency(monthProfit)} Month Net
            </p>
          )}
        </div>

        <button
          onClick={handleNextMonth}
          disabled={activeMonthIdx <= 0}
          className="p-2 rounded-xl text-[#71717A] hover:text-white bg-[#1C1C24] disabled:opacity-30 disabled:hover:text-[#71717A] transition-colors"
        >
          <ChevronRight size={20} />
        </button>
      </div>

      {/* Recent Sessions List Container with Gestures */}
      <div 
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="flex flex-col gap-3 min-h-[300px]"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#71717A]">
            Logs for this Month
          </h2>
          <span className="text-xs text-[#71717A] font-semibold">
            {filteredSessions.length} sessions
          </span>
        </div>

        {filteredSessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 p-12 text-center flex flex-col items-center justify-center gap-2">
            <p className="text-sm font-semibold text-[#71717A]">No records found for this month.</p>
            <p className="text-[10px] text-[#52525B]">Swipe left or right to change months.</p>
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

      {/* Modals & Sheets */}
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
