import { useState } from 'react'
import { Plus, ChevronRight, Archive } from 'lucide-react'
import { useVenues, useVenueGroups, saveVenue, saveVenueGroup, archiveVenue, archiveVenueGroup } from '@/hooks/useVenues'
import { useAuth } from '@/lib/auth'
import { cn, formatCurrency } from '@/lib/utils'
import { parseCents, centsToInput } from '@/lib/money'
import { generateUUID } from '@/lib/uuid'
import type { Venue, VenueGroup } from '@/types'

function generateId() {
  return generateUUID()
}

// ── Venue Group Form ─────────────────────────────────────────────────────────

interface VenueGroupFormProps {
  initial?: VenueGroup
  userId: string
  onSave: () => void
  onCancel: () => void
}

function VenueGroupForm({ initial, userId, onSave, onCancel }: VenueGroupFormProps) {
  const [name, setName] = useState(initial?.name ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    await saveVenueGroup({
      id: initial?.id ?? generateId(),
      userId,
      name: name.trim(),
      notes: notes.trim() || undefined,
      isArchived: initial?.isArchived ?? false,
    })
    setSaving(false)
    onSave()
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4">
      <p className="text-sm font-semibold text-[var(--color-text-primary)]">
        {initial ? 'Edit Venue Group' : 'New Venue Group'}
      </p>
      <input
        required autoFocus
        placeholder="Group name (e.g. Texas Card House)"
        value={name} onChange={e => setName(e.target.value)}
        className="input"
      />
      <input
        placeholder="Notes (optional)"
        value={notes} onChange={e => setNotes(e.target.value)}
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

// ── Venue Form ───────────────────────────────────────────────────────────────

interface VenueFormProps {
  initial?: Venue
  userId: string
  venueGroups: VenueGroup[]
  onSave: () => void
  onCancel: () => void
}

function VenueForm({ initial, userId, venueGroups, onSave, onCancel }: VenueFormProps) {
  const [name, setName] = useState(initial?.name ?? '')
  const [address, setAddress] = useState(initial?.address ?? '')
  const [phone, setPhone] = useState(initial?.phone ?? '')
  const [hourlyRate, setHourlyRate] = useState(centsToInput(initial?.currentHourlyRate))
  const [venueGroupId, setVenueGroupId] = useState(initial?.venueGroupId ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [saving, setSaving] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    await saveVenue({
      id: initial?.id ?? generateId(),
      userId,
      name: name.trim(),
      address: address.trim() || undefined,
      phone: phone.trim() || undefined,
      currentHourlyRate: hourlyRate ? (parseCents(hourlyRate) ?? undefined) : undefined,
      venueGroupId: venueGroupId || undefined,
      notes: notes.trim() || undefined,
      currency: 'USD',
      isArchived: initial?.isArchived ?? false,
    })
    setSaving(false)
    onSave()
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4">
      <p className="text-sm font-semibold text-[var(--color-text-primary)]">
        {initial ? 'Edit Venue' : 'New Venue'}
      </p>
      <input required autoFocus placeholder="Venue name" value={name} onChange={e => setName(e.target.value)} className="input" />
      <input placeholder="Address (optional)" value={address} onChange={e => setAddress(e.target.value)} className="input" />
      <input placeholder="Phone (optional)" value={phone} onChange={e => setPhone(e.target.value)} className="input" />
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
        <input
          placeholder="Hourly rate (optional)"
          type="number" min="0" step="0.50"
          value={hourlyRate} onChange={e => setHourlyRate(e.target.value)}
          className="input" style={{ paddingLeft: '1.75rem' }}
        />
      </div>
      {venueGroups.length > 0 && (
        <select value={venueGroupId} onChange={e => setVenueGroupId(e.target.value)} className="input">
          <option value="">No group</option>
          {venueGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      )}
      <input placeholder="Notes (optional)" value={notes} onChange={e => setNotes(e.target.value)} className="input" />
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn-primary flex-1">
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} className="btn-secondary flex-1">Cancel</button>
      </div>
    </form>
  )
}

// ── Main Tab ─────────────────────────────────────────────────────────────────

type FormMode =
  | { type: 'none' }
  | { type: 'newVenue' }
  | { type: 'editVenue'; venue: Venue }
  | { type: 'newGroup' }
  | { type: 'editGroup'; group: VenueGroup }

export function VenuesTab() {
  const { user } = useAuth()
  const venues = useVenues()
  const venueGroups = useVenueGroups()
  const [form, setForm] = useState<FormMode>({ type: 'none' })

  if (!user) return null

  return (
    <div className="flex flex-col gap-4">

      {/* Venue Groups */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">Venue Groups</h2>
          <button onClick={() => setForm({ type: 'newGroup' })} className="icon-btn">
            <Plus size={16} />
          </button>
        </div>

        {form.type === 'newGroup' && (
          <VenueGroupForm userId={user.id} onSave={() => setForm({ type: 'none' })} onCancel={() => setForm({ type: 'none' })} />
        )}
        {form.type === 'editGroup' && (
          <VenueGroupForm initial={form.group} userId={user.id} onSave={() => setForm({ type: 'none' })} onCancel={() => setForm({ type: 'none' })} />
        )}

        {venueGroups.length === 0 && form.type !== 'newGroup' ? (
          <p className="text-sm text-[var(--color-text-muted)]">No venue groups yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {venueGroups.map(g => (
              <li key={g.id} className="list-row">
                <span className="flex-1 text-sm font-medium">{g.name}</span>
                <button onClick={() => setForm({ type: 'editGroup', group: g })} className="icon-btn"><ChevronRight size={16} /></button>
                <button onClick={() => archiveVenueGroup(g.id)} className="icon-btn text-[var(--color-text-muted)]"><Archive size={16} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="border-t border-[var(--color-border)]" />

      {/* Venues */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">Venues</h2>
          <button onClick={() => setForm({ type: 'newVenue' })} className="icon-btn">
            <Plus size={16} />
          </button>
        </div>

        {form.type === 'newVenue' && (
          <VenueForm userId={user.id} venueGroups={venueGroups} onSave={() => setForm({ type: 'none' })} onCancel={() => setForm({ type: 'none' })} />
        )}
        {form.type === 'editVenue' && (
          <VenueForm initial={form.venue} userId={user.id} venueGroups={venueGroups} onSave={() => setForm({ type: 'none' })} onCancel={() => setForm({ type: 'none' })} />
        )}

        {venues.length === 0 && form.type !== 'newVenue' ? (
          <p className="text-sm text-[var(--color-text-muted)]">No venues yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {venues.map(v => (
              <li key={v.id} className="list-row">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{v.name}</p>
                  {v.currentHourlyRate && (
                    <p className="text-xs text-[var(--color-text-muted)]">{formatCurrency(v.currentHourlyRate)}/hr</p>
                  )}
                </div>
                <button onClick={() => setForm({ type: 'editVenue', venue: v })} className="icon-btn"><ChevronRight size={16} /></button>
                <button onClick={() => archiveVenue(v.id)} className={cn('icon-btn text-[var(--color-text-muted)]')}><Archive size={16} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
