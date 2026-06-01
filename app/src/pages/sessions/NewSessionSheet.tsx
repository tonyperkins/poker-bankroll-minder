import { useState, useEffect } from 'react'
import { X } from 'lucide-react'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { startCashSession } from '@/hooks/useSessions'
import { useAuth } from '@/lib/auth'
import { deriveGameLabel } from '@/types'
import { parseCents } from '@/lib/money'
import { cn } from '@/lib/utils'

interface NewSessionSheetProps {
  onClose: () => void
}

export function NewSessionSheet({ onClose }: NewSessionSheetProps) {
  const { user } = useAuth()
  const venues = useVenues()
  const gameConfigs = useGameConfigs()

  const [venueId, setVenueId] = useState('')
  const [gameConfigId, setGameConfigId] = useState('')

  useEffect(() => {
    if (venues.length > 0 && !venueId) setVenueId(venues[0].id)
  }, [venues, venueId])

  useEffect(() => {
    if (gameConfigs.length > 0 && !gameConfigId) setGameConfigId(gameConfigs[0].id)
  }, [gameConfigs, gameConfigId])

  const [buyIn, setBuyIn] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleStart(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    const amount = parseCents(buyIn)
    if (!venueId) { setError('Select a venue'); return }
    if (!gameConfigId) { setError('Select a game'); return }
    if (!amount || amount <= 0) { setError('Enter a valid buy-in amount'); return }
    setSaving(true)
    await startCashSession(user.id, venueId, gameConfigId, amount)
    setSaving(false)
    onClose()
  }

  const hasVenues = venues.length > 0
  const hasGames = gameConfigs.length > 0

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative flex flex-col gap-4 rounded-t-2xl border-t border-[var(--color-border)] bg-[var(--color-surface)] p-6 pb-10">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">New Cash Session</h2>
          <button onClick={onClose} className="icon-btn"><X size={18} /></button>
        </div>

        {(!hasVenues || !hasGames) && (
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3 text-sm text-[var(--color-text-muted)]">
            {!hasVenues && <p>⚠ Add a venue in Settings before starting a session.</p>}
            {!hasGames && <p>⚠ Add a game config in Settings before starting a session.</p>}
          </div>
        )}

        <form onSubmit={handleStart} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Venue</label>
            <select value={venueId} onChange={e => setVenueId(e.target.value)} className="input" disabled={!hasVenues}>
              {venues.length === 0
                ? <option>No venues — add one in Settings</option>
                : venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)
              }
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Game</label>
            <select value={gameConfigId} onChange={e => setGameConfigId(e.target.value)} className="input" disabled={!hasGames}>
              {gameConfigs.length === 0
                ? <option>No games — add one in Settings</option>
                : gameConfigs.map(g => <option key={g.id} value={g.id}>{deriveGameLabel(g)}</option>)
              }
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Initial Buy-in</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
              <input
                type="number" min="1" step="1" required
                autoFocus
                placeholder="200"
                value={buyIn} onChange={e => setBuyIn(e.target.value)}
                className="input"
                style={{ paddingLeft: '1.75rem' }}
              />
            </div>
          </div>

          {error && <p className="text-sm text-[var(--color-red)]">{error}</p>}

          <button
            type="submit"
            disabled={saving || !hasVenues || !hasGames}
            className={cn('btn-primary mt-1', (!hasVenues || !hasGames) && 'opacity-40 cursor-not-allowed')}
          >
            {saving ? 'Starting…' : 'Start Session'}
          </button>
        </form>
      </div>
    </div>
  )
}
