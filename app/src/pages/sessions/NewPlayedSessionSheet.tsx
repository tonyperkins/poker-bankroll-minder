import { useState } from 'react'
import { X } from 'lucide-react'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { startCashSession, closeCashSession } from '@/hooks/useSessions'
import { useAuth } from '@/lib/auth'
import { deriveGameLabel } from '@/types'

interface NewPlayedSessionSheetProps {
  onClose: () => void
}

export function NewPlayedSessionSheet({ onClose }: NewPlayedSessionSheetProps) {
  const { user } = useAuth()
  const venues = useVenues()
  const gameConfigs = useGameConfigs()

  const [venueId, setVenueId] = useState('')
  const [gameConfigId, setGameConfigId] = useState('')
  const [buyIn, setBuyIn] = useState('')
  const [cashOut, setCashOut] = useState('')
  const [startedAt, setStartedAt] = useState('')
  const [endedAt, setEndedAt] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Default dropdown selections once loaded
  if (venues.length > 0 && !venueId) setVenueId(venues[0].id)
  if (gameConfigs.length > 0 && !gameConfigId) setGameConfigId(gameConfigs[0].id)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    const initialBuyIn = parseFloat(buyIn)
    const finalCashOut = parseFloat(cashOut)
    
    if (!venueId) { setError('Select a venue'); return }
    if (!gameConfigId) { setError('Select a game'); return }
    if (!initialBuyIn || initialBuyIn <= 0) { setError('Enter a valid buy-in amount'); return }
    if (isNaN(finalCashOut) || finalCashOut < 0) { setError('Enter a valid cash-out amount'); return }
    if (!startedAt || !endedAt) { setError('Select start and end times'); return }
    if (new Date(endedAt) <= new Date(startedAt)) { setError('End time must be after start time'); return }

    setSaving(true)
    try {
      // 1. Start session
      const sessionId = await startCashSession(user.id, venueId, gameConfigId, initialBuyIn)
      
      // 2. Tweak session details locally so startedAt matches history
      const { db } = await import('@/lib/db')
      const session = await db.cashSessions.get(sessionId)
      if (session) {
        session.startedAt = new Date(startedAt).toISOString()
        session.buyIns[0].occurredAt = new Date(startedAt).toISOString()
        await db.cashSessions.put(session)
      }

      // 3. Close session with final cashOut and custom endedAt
      await closeCashSession(sessionId, finalCashOut, notes || undefined)
      
      // 4. Force override endedAt
      const closedSession = await db.cashSessions.get(sessionId)
      if (closedSession) {
        closedSession.endedAt = new Date(endedAt).toISOString()
        closedSession.updatedAt = new Date().toISOString()
        closedSession._syncStatus = 'pending'
        await db.cashSessions.put(closedSession)
        
        // Sync custom times up to Supabase
        const { supabase } = await import('@/lib/supabase')
        await supabase.from('sessions').update({
          started_at: closedSession.startedAt,
          ended_at: closedSession.endedAt,
        }).eq('id', sessionId)
      }
      onClose()
    } catch (err: any) {
      setError(err.message || 'Something went wrong')
    } finally {
      setSaving(false)
    }
  }

  const hasVenues = venues.length > 0
  const hasGames = gameConfigs.length > 0

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative flex flex-col gap-4 overflow-y-auto rounded-t-2xl border-t border-[var(--color-border)] bg-[var(--color-surface)] p-6 pb-10 max-h-[90dvh]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">New Played Session</h2>
          <button onClick={onClose} className="icon-btn"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Venue</label>
            <select value={venueId} onChange={e => setVenueId(e.target.value)} className="input" disabled={!hasVenues}>
              {venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Game</label>
            <select value={gameConfigId} onChange={e => setGameConfigId(e.target.value)} className="input" disabled={!hasGames}>
              {gameConfigs.map(g => <option key={g.id} value={g.id}>{deriveGameLabel(g)}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">Buy-in</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
                <input
                  type="number" required placeholder="200"
                  value={buyIn} onChange={e => setBuyIn(e.target.value)}
                  className="input" style={{ paddingLeft: '1.75rem' }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">Cash-out</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
                <input
                  type="number" required placeholder="0"
                  value={cashOut} onChange={e => setCashOut(e.target.value)}
                  className="input" style={{ paddingLeft: '1.75rem' }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">Start Date & Time</label>
              <input
                type="datetime-local" required
                value={startedAt} onChange={e => setStartedAt(e.target.value)}
                className="input"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">End Date & Time</label>
              <input
                type="datetime-local" required
                value={endedAt} onChange={e => setEndedAt(e.target.value)}
                className="input"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Notes (optional)</label>
            <input
              placeholder="Good table, tight game..."
              value={notes} onChange={e => setNotes(e.target.value)}
              className="input"
            />
          </div>

          {error && <p className="text-sm text-[var(--color-red)]">{error}</p>}

          <button
            type="submit"
            disabled={saving || !hasVenues || !hasGames}
            className="btn-primary mt-1"
          >
            {saving ? 'Saving…' : 'Add Session Log'}
          </button>
        </form>
      </div>
    </div>
  )
}
