import { useState } from 'react'
import { X } from 'lucide-react'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { logCompletedCashSession, logCompletedTournament } from '@/hooks/useSessions'
import { useAuth } from '@/lib/auth'
import { deriveGameLabel } from '@/types'
import { parseCents } from '@/lib/money'
import { cn } from '@/lib/utils'

interface NewPlayedSessionSheetProps {
  onClose: () => void
}

export function NewPlayedSessionSheet({ onClose }: NewPlayedSessionSheetProps) {
  const { user } = useAuth()
  const venues = useVenues()
  const gameConfigs = useGameConfigs()

  const [format, setFormat] = useState<'cash' | 'tournament'>('cash')
  const [venueId, setVenueId] = useState('')
  const [gameConfigId, setGameConfigId] = useState('')
  const [tournamentName, setTournamentName] = useState('')
  const [buyIn, setBuyIn] = useState('')
  const [cashOut, setCashOut] = useState('')
  const [place, setPlace] = useState('')
  const [startedAt, setStartedAt] = useState('')
  const [endedAt, setEndedAt] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Default dropdown selections once loaded
  if (venues.length > 0 && !venueId) setVenueId(venues[0].id)
  if (gameConfigs.length > 0 && !gameConfigId) setGameConfigId(gameConfigs[0].id)

  const isCash = format === 'cash'

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    const initialBuyIn = parseCents(buyIn)
    const finalResult = parseCents(cashOut)

    if (!venueId) { setError('Select a venue'); return }
    if (!gameConfigId) { setError('Select a game'); return }
    if (!initialBuyIn || initialBuyIn <= 0) { setError('Enter a valid buy-in amount'); return }
    if (finalResult === null || finalResult < 0) { setError(`Enter a valid ${isCash ? 'cash-out' : 'payout'} amount`); return }
    if (!startedAt || !endedAt) { setError('Select start and end times'); return }
    if (new Date(endedAt) <= new Date(startedAt)) { setError('End time must be after start time'); return }

    setSaving(true)
    try {
      if (isCash) {
        await logCompletedCashSession({
          userId: user.id,
          venueId,
          gameConfigId,
          buyIn: initialBuyIn,
          cashOut: finalResult,
          startedAt: new Date(startedAt).toISOString(),
          endedAt: new Date(endedAt).toISOString(),
          notes: notes || undefined,
        })
      } else {
        await logCompletedTournament({
          userId: user.id,
          venueId,
          gameConfigId,
          buyIn: initialBuyIn,
          payout: finalResult,
          place: place ? Number(place) : undefined,
          startedAt: new Date(startedAt).toISOString(),
          endedAt: new Date(endedAt).toISOString(),
          tournamentName: tournamentName || undefined,
          notes: notes || undefined,
        })
      }
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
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
          <h2 className="text-lg font-bold">New Played {isCash ? 'Cash' : 'Tournament'} Session</h2>
          <button onClick={onClose} className="icon-btn"><X size={18} /></button>
        </div>

        {/* Cash / Tournament toggle */}
        <div className="grid grid-cols-2 gap-1.5 bg-[var(--color-surface-raised)] p-1 rounded-xl">
          {(['cash', 'tournament'] as const).map(f => (
            <button
              key={f}
              type="button"
              onClick={() => setFormat(f)}
              className={cn(
                'rounded-lg py-2 text-center text-xs font-bold capitalize transition-all',
                format === f ? 'bg-[var(--color-accent)] text-white shadow' : 'text-[var(--color-text-muted)]'
              )}
            >
              {f}
            </button>
          ))}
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

          {!isCash && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">Tournament Name (optional)</label>
              <input
                type="text" placeholder="e.g. WSOP Circuit"
                value={tournamentName} onChange={e => setTournamentName(e.target.value)}
                className="input"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">{isCash ? 'Buy-in' : 'Entry'}</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
                <input
                  type="number" step="0.01" required placeholder="200"
                  value={buyIn} onChange={e => setBuyIn(e.target.value)}
                  className="input" style={{ paddingLeft: '1.75rem' }}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">{isCash ? 'Cash-out' : 'Payout'}</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
                <input
                  type="number" step="0.01" required placeholder="0"
                  value={cashOut} onChange={e => setCashOut(e.target.value)}
                  className="input" style={{ paddingLeft: '1.75rem' }}
                />
              </div>
            </div>
          </div>

          {!isCash && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">Finishing Place (optional)</label>
              <input
                type="number" min="1" step="1" placeholder="e.g. 12"
                value={place} onChange={e => setPlace(e.target.value)}
                className="input"
              />
            </div>
          )}

          {/* Stacked full-width so the native datetime-local value isn't clipped */}
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">Start Date & Time</label>
              <input
                type="datetime-local" required
                value={startedAt} onChange={e => setStartedAt(e.target.value)}
                className="input w-full"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">End Date & Time</label>
              <input
                type="datetime-local" required
                value={endedAt} onChange={e => setEndedAt(e.target.value)}
                className="input w-full"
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
            {saving ? 'Saving…' : 'Log Session'}
          </button>
        </form>
      </div>
    </div>
  )
}
