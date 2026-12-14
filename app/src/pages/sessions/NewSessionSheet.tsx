import { useState, useEffect } from 'react'
import { X } from 'lucide-react'
import { useVenues } from '@/hooks/useVenues'
import { useGameConfigs } from '@/hooks/useGameConfigs'
import { startCashSession, startTournamentSession, useOpenSession, OpenSessionError } from '@/hooks/useSessions'
import { useAuth } from '@/lib/auth'
import { deriveGameLabel } from '@/types'
import { parseCents } from '@/lib/money'
import { cn } from '@/lib/utils'

interface NewSessionSheetProps {
  onClose: () => void
}

const PREFS_KEY = 'new_session_prefs'

interface SessionPrefs {
  format: 'cash' | 'tournament'
  venueId: string
  gameConfigId: string
  buyIn: string
}

function loadPrefs(userId: string): Partial<SessionPrefs> {
  try {
    const raw = localStorage.getItem(`${PREFS_KEY}:${userId}`)
    return raw ? (JSON.parse(raw) as Partial<SessionPrefs>) : {}
  } catch {
    return {}
  }
}

function savePrefs(userId: string, prefs: Partial<SessionPrefs>) {
  try {
    localStorage.setItem(`${PREFS_KEY}:${userId}`, JSON.stringify(prefs))
  } catch {
    // ignore
  }
}

export function NewSessionSheet({ onClose }: NewSessionSheetProps) {
  const { user } = useAuth()
  const venues = useVenues()
  const gameConfigs = useGameConfigs()
  const openSession = useOpenSession()

  const [saved] = useState(() => user ? loadPrefs(user.id) : {})

  const [format, setFormat]               = useState<'cash' | 'tournament'>(saved.format ?? 'cash')
  const [venueId, setVenueId]             = useState(saved.venueId ?? '')
  const [gameConfigId, setGameConfigId]   = useState(saved.gameConfigId ?? '')
  const [tournamentName, setTournamentName] = useState('')
  const [buyIn, setBuyIn]                 = useState(saved.buyIn ?? '')
  const [saving, setSaving]               = useState(false)
  const [error, setError]                 = useState<string | null>(null)

  // Fall back to first venue/game if saved ID is no longer valid
  useEffect(() => {
    if (venues.length > 0 && (!venueId || !venues.find(v => v.id === venueId))) {
      setVenueId(venues[0].id)
    }
  }, [venues])  // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (gameConfigs.length > 0 && (!gameConfigId || !gameConfigs.find(g => g.id === gameConfigId))) {
      setGameConfigId(gameConfigs[0].id)
    }
  }, [gameConfigs])  // eslint-disable-line react-hooks/exhaustive-deps

  async function handleStart(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    const amount = parseCents(buyIn)
    if (!venueId)      { setError('Select a venue'); return }
    if (!gameConfigId) { setError('Select a game'); return }
    if (!amount || amount <= 0) { setError('Enter a valid buy-in amount'); return }
    if (openSession) {
      setError('Close your current live session on the Sessions tab before starting a new one.')
      return
    }

    setSaving(true)
    try {
      if (format === 'cash') {
        await startCashSession(user.id, venueId, gameConfigId, amount)
      } else {
        await startTournamentSession(user.id, venueId, gameConfigId, amount, tournamentName || undefined)
      }
      savePrefs(user.id, { format, venueId, gameConfigId, buyIn })
      onClose()
    } catch (err) {
      setError(err instanceof OpenSessionError ? err.message : 'Could not start session')
    } finally {
      setSaving(false)
    }
  }

  const hasVenues = venues.length > 0
  const hasGames  = gameConfigs.length > 0
  const isCash    = format === 'cash'

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative flex flex-col gap-4 rounded-t-2xl border-t border-[var(--color-border)] bg-[var(--color-surface)] p-6 pb-10">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">New {isCash ? 'Cash' : 'Tournament'} Session</h2>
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

        {openSession && (
          <div className="rounded-lg border border-[var(--color-accent)]/30 bg-[var(--color-accent)]/10 p-3 text-sm text-[var(--color-text-primary)]">
            <p>
              You have a live {openSession.kind} session in progress. Close it on the Sessions tab
              before starting another. (Multi-session support is planned for a future release.)
            </p>
          </div>
        )}

        {(!hasVenues || !hasGames) && (
          <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-3 text-sm text-[var(--color-text-muted)]">
            {!hasVenues && <p>⚠ Add a venue in Settings before starting a session.</p>}
            {!hasGames  && <p>⚠ Add a game config in Settings before starting a session.</p>}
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

          {!isCash && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">Tournament Name (optional)</label>
              <input
                type="text"
                placeholder="e.g. WSOP Circuit"
                value={tournamentName} onChange={e => setTournamentName(e.target.value)}
                className="input"
              />
            </div>
          )}

          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">
              {isCash ? 'Initial Buy-in' : 'Entry / Buy-in'}
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
              <input
                type="number" min="0.01" step="0.01" required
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
            disabled={saving || !hasVenues || !hasGames || !!openSession}
            className={cn('btn-primary mt-1', (!hasVenues || !hasGames || openSession) && 'opacity-40 cursor-not-allowed')}
          >
            {saving ? 'Starting…' : 'Start Session'}
          </button>
        </form>
      </div>
    </div>
  )
}
