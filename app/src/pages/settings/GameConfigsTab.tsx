import { useState } from 'react'
import { Plus, ChevronRight, Archive } from 'lucide-react'
import { useGameConfigs, saveGameConfig, archiveGameConfig } from '@/hooks/useGameConfigs'
import { useAuth } from '@/lib/auth'
import { deriveGameLabel } from '@/types'
import { generateUUID } from '@/lib/uuid'
import type { GameConfig, GameFamily, BettingStructure } from '@/types'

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

export function GameConfigsTab() {
  const { user } = useAuth()
  const configs = useGameConfigs()
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<GameConfig | null>(null)

  if (!user) return null

  return (
    <div className="flex flex-col gap-4">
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
        <GameConfigForm
          initial={editing}
          userId={user.id}
          onSave={() => setEditing(null)}
          onCancel={() => setEditing(null)}
        />
      )}

      {configs.length === 0 && !showForm ? (
        <p className="text-sm text-[var(--color-text-muted)]">No game configs yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {configs.map(c => (
            <li key={c.id} className="list-row">
              <span className="flex-1 text-sm font-medium">{deriveGameLabel(c)}</span>
              <button onClick={() => { setShowForm(false); setEditing(c) }} className="icon-btn"><ChevronRight size={16} /></button>
              <button onClick={() => archiveGameConfig(c.id)} className="icon-btn text-[var(--color-text-muted)]"><Archive size={16} /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
