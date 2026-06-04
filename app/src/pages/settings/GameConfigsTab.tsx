import { useState } from 'react'
import { Plus, Archive, ChevronRight } from 'lucide-react'
import { useGameConfigs, saveGameConfig, archiveGameConfig } from '@/hooks/useGameConfigs'
import { useAuth } from '@/lib/auth'
import { deriveGameLabel } from '@/types'
import { generateUUID } from '@/lib/uuid'
import { db } from '@/lib/db'
import type { GameConfig, GameFamily, BettingStructure } from '@/types'
import { SwipeToArchive } from './SwipeToArchive'

function generateId() { return generateUUID() }

const GAME_FAMILIES: { value: GameFamily; label: string }[] = [
  { value: 'holdem', label: "Hold'em" },
  { value: 'omaha', label: 'Omaha' },
  { value: 'stud', label: 'Stud' },
  { value: 'draw', label: 'Draw' },
  { value: 'mixed', label: 'Mixed' },
]

const BETTING_STRUCTURES: { value: BettingStructure; label: string }[] = [
  { value: 'no_limit', label: 'No Limit' },
  { value: 'pot_limit', label: 'Pot Limit' },
  { value: 'fixed_limit', label: 'Fixed Limit' },
  { value: 'spread_limit', label: 'Spread Limit' },
  { value: 'cap_limit', label: 'Cap Limit' },
]

interface GameConfigFormProps {
  initial?: GameConfig
  userId: string
  onSave: () => void
  onCancel: () => void
}

function GameConfigForm({ initial, userId, onSave, onCancel }: GameConfigFormProps) {
  const [gameFamily, setGameFamily] = useState<GameFamily>(initial?.gameFamily ?? 'holdem')
  const [bettingStructure, setBettingStructure] = useState<BettingStructure>(initial?.bettingStructure ?? 'no_limit')
  const [stakesInput, setStakesInput] = useState(initial?.stakes.join('/') ?? '')
  const [name, setName] = useState(initial?.name ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function parseStakes(input: string): number[] | null {
    const parts = input.split('/').map(s => parseFloat(s.trim()))
    if (parts.some(isNaN) || parts.length < 2) return null
    return parts
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const stakes = parseStakes(stakesInput)
    if (!stakes) { setError('Enter stakes as numbers separated by / (e.g. 1/2 or 1/2/5)'); return }
    setError(null)
    setSaving(true)
    await saveGameConfig({
      id: initial?.id ?? generateId(),
      userId,
      name: name.trim() || undefined,
      gameFamily,
      bettingStructure,
      stakes,
      isArchived: initial?.isArchived ?? false,
    })
    setSaving(false)
    onSave()
  }

  const preview = parseStakes(stakesInput)
  const previewConfig = preview ? { gameFamily, bettingStructure, stakes: preview, name: name.trim() || undefined } as GameConfig : null

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4">
      <p className="text-sm font-semibold text-[var(--color-text-primary)]">
        {initial ? 'Edit Game Config' : 'New Game Config'}
      </p>

      <div className="grid grid-cols-2 gap-2">
        <select value={gameFamily} onChange={e => setGameFamily(e.target.value as GameFamily)} className="input">
          {GAME_FAMILIES.map(f => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
        <select value={bettingStructure} onChange={e => setBettingStructure(e.target.value as BettingStructure)} className="input">
          {BETTING_STRUCTURES.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </div>

      <div>
        <input
          required
          placeholder="Stakes: 1/2 or 1/2/5"
          value={stakesInput} onChange={e => setStakesInput(e.target.value)}
          className="input w-full"
        />
        {previewConfig && (
          <p className="mt-1 text-xs text-[var(--color-text-muted)]">
            Preview: <span className="text-[var(--color-text-primary)]">{deriveGameLabel(previewConfig)}</span>
          </p>
        )}
        {error && <p className="mt-1 text-xs text-[var(--color-red)]">{error}</p>}
      </div>

      <input
        placeholder="Custom name (optional — overrides auto label)"
        value={name} onChange={e => setName(e.target.value)}
        className="input"
      />

      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn-primary flex-1">
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary flex-1">Cancel</button>
      </div>
    </form>
  )
}

interface ArchivePending {
  config: GameConfig
  sessionCount: number
}

function ArchiveConfirmDialog({ config, sessionCount, onConfirm, onCancel }: ArchivePending & { onConfirm: () => void; onCancel: () => void }) {
  const label = deriveGameLabel(config)
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4" onClick={onCancel}>
      <div
        className="w-full max-w-md rounded-2xl bg-[#1C1C24] p-5 flex flex-col gap-4 animate-in slide-in-from-bottom-4 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div>
          <p className="text-base font-bold text-white">Archive "{label}"?</p>
          {sessionCount > 0 ? (
            <p className="text-sm text-[#A1A1AA] mt-1">
              This game config has <span className="text-white font-semibold">{sessionCount} session{sessionCount !== 1 ? 's' : ''}</span>. Archiving hides it from active lists but all session history is preserved.
            </p>
          ) : (
            <p className="text-sm text-[#A1A1AA] mt-1">It will be hidden from active lists. No sessions are attached.</p>
          )}
        </div>
        <div className="flex gap-2">
          <button onClick={onCancel} className="btn-secondary flex-1">Cancel</button>
          <button
            onClick={onConfirm}
            className="flex-1 rounded-xl bg-orange-500/20 text-orange-400 font-semibold py-2.5 text-sm hover:bg-orange-500/30 transition-colors"
          >
            Archive
          </button>
        </div>
      </div>
    </div>
  )
}

export function GameConfigsTab() {
  const { user } = useAuth()
  const configs = useGameConfigs()
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<GameConfig | null>(null)
  const [archivePending, setArchivePending] = useState<ArchivePending | null>(null)

  async function requestArchive(c: GameConfig) {
    const count = await db.sessions.where('gameConfigId').equals(c.id).count()
    setArchivePending({ config: c, sessionCount: count })
  }

  async function confirmArchive() {
    if (!archivePending) return
    await archiveGameConfig(archivePending.config.id)
    setArchivePending(null)
    if (editing?.id === archivePending.config.id) setEditing(null)
  }

  if (!user) return null

  return (
    <div className="flex flex-col gap-4">
      {archivePending && (
        <ArchiveConfirmDialog
          {...archivePending}
          onConfirm={confirmArchive}
          onCancel={() => setArchivePending(null)}
        />
      )}

      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">Game Configs</h2>
        <button onClick={() => { setEditing(null); setShowForm(true) }} className="icon-btn">
          <Plus size={16} />
        </button>
      </div>

      {(showForm && !editing) && (
        <GameConfigForm
          userId={user.id}
          onSave={() => setShowForm(false)}
          onCancel={() => setShowForm(false)}
        />
      )}
      {editing && (
        <div className="flex flex-col gap-2">
          <GameConfigForm
            initial={editing}
            userId={user.id}
            onSave={() => setEditing(null)}
            onCancel={() => setEditing(null)}
          />
          <button
            onClick={() => requestArchive(editing)}
            className="flex items-center gap-2 text-orange-400 text-sm font-medium px-1 py-1"
          >
            <Archive size={14} /> Archive this config
          </button>
        </div>
      )}

      {configs.length === 0 && !showForm ? (
        <p className="text-sm text-[var(--color-text-muted)]">No game configs yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {configs.map(c => (
            <SwipeToArchive key={c.id} onArchive={() => requestArchive(c)}>
              <button
                onClick={() => { setShowForm(false); setEditing(c) }}
                className="list-row w-full text-left"
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{deriveGameLabel(c)}</p>
                  <p className="text-[10px] text-[var(--color-text-muted)] truncate">Tap to edit · Swipe to archive</p>
                </div>
                <ChevronRight size={16} className="shrink-0 text-[var(--color-text-muted)]" />
              </button>
            </SwipeToArchive>
          ))}
        </ul>
      )}
    </div>
  )
}
