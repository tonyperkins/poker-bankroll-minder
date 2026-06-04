import { useState } from 'react'
import { Plus, Archive, ChevronRight } from 'lucide-react'
import { useVenues, useVenueGroups, saveVenue, saveVenueGroup, archiveVenue, archiveVenueGroup } from '@/hooks/useVenues'
import { useAuth } from '@/lib/auth'
import { formatCurrency } from '@/lib/utils'
import { parseCents, centsToInput } from '@/lib/money'
import { generateUUID } from '@/lib/uuid'
import { db } from '@/lib/db'
import type { Venue, VenueGroup } from '@/types'
import { SwipeToArchive } from './SwipeToArchive'

function generateId() { return generateUUID() }

// ── Archive confirmation dialog ───────────────────────────────────────────────

interface ArchiveConfirmProps {
  name: string
  sessionCount: number
  onConfirm: () => void
  onCancel: () => void
}

function ArchiveConfirmDialog({ name, sessionCount, onConfirm, onCancel }: ArchiveConfirmProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4" onClick={onCancel}>
      <div
        className="w-full max-w-md rounded-2xl bg-[#1C1C24] p-5 flex flex-col gap-4 animate-in slide-in-from-bottom-4 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div>
          <p className="text-base font-bold text-white">Archive "{name}"?</p>
          {sessionCount > 0 ? (
            <p className="text-sm text-[#A1A1AA] mt-1">
              This venue has <span className="text-white font-semibold">{sessionCount} session{sessionCount !== 1 ? 's' : ''}</span>. Archiving hides it from active lists but all session history is preserved.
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

// ── Venue Group Form ──────────────────────────────────────────────────────────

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
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4 mb-2">
      <p className="text-sm font-semibold text-[var(--color-text-primary)]">
        {initial ? 'Edit Venue Group' : 'New Venue Group'}
      </p>
      <input required autoFocus placeholder="Group name" value={name} onChange={e => setName(e.target.value)} className="input" />
      <input placeholder="Notes (optional)" value={notes} onChange={e => setNotes(e.target.value)} className="input" />
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" onClick={onCancel} className="btn-secondary flex-1">Cancel</button>
      </div>
    </form>
  )
}

// ── Venue Form ────────────────────────────────────────────────────────────────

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
    <form onSubmit={handleSubmit} className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4 mb-2">
      <p className="text-sm font-semibold text-[var(--color-text-primary)]">{initial ? 'Edit Venue' : 'New Venue'}</p>
      <input required autoFocus placeholder="Venue name" value={name} onChange={e => setName(e.target.value)} className="input" />
      <input placeholder="Address (optional)" value={address} onChange={e => setAddress(e.target.value)} className="input" />
      <input placeholder="Phone (optional)" value={phone} onChange={e => setPhone(e.target.value)} className="input" />
      <div className="relative">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
        <input
          placeholder="Hourly rate (optional)" type="number" min="0" step="0.50"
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
        <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Saving…' : 'Save'}</button>
        <button type="button" onClick={onCancel} className="btn-secondary flex-1">Cancel</button>
      </div>
    </form>
  )
}

// ── Venue row with swipe-to-archive ──────────────────────────────────────────

interface VenueRowProps {
  venue: Venue
  onEdit: () => void
  onArchiveRequest: () => void
}

function VenueRow({ venue, onEdit, onArchiveRequest }: VenueRowProps) {
  return (
    <SwipeToArchive onArchive={onArchiveRequest}>
      <button
        onClick={onEdit}
        className="list-row w-full text-left"
      >
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{venue.name}</p>
          <p className="text-[10px] text-[var(--color-text-muted)] truncate">
            {venue.currentHourlyRate ? `${formatCurrency(venue.currentHourlyRate)}/hr · ` : ''}
            Tap to edit · Swipe to archive
          </p>
        </div>
        <ChevronRight size={16} className="shrink-0 text-[var(--color-text-muted)]" />
      </button>
    </SwipeToArchive>
  )
}

// ── Main Tab ──────────────────────────────────────────────────────────────────

type FormMode =
  | { type: 'none' }
  | { type: 'newVenue' }
  | { type: 'editVenue'; venue: Venue }
  | { type: 'newGroup' }
  | { type: 'editGroup'; group: VenueGroup }

interface ArchivePending {
  kind: 'venue' | 'group'
  id: string
  name: string
  sessionCount: number
}

export function VenuesTab() {
  const { user } = useAuth()
  const venues = useVenues()
  const venueGroups = useVenueGroups()
  const [form, setForm] = useState<FormMode>({ type: 'none' })
  const [archivePending, setArchivePending] = useState<ArchivePending | null>(null)

  async function requestArchiveVenue(v: Venue) {
    const count = await db.sessions.where('venueId').equals(v.id).count()
    setArchivePending({ kind: 'venue', id: v.id, name: v.name, sessionCount: count })
  }

  async function requestArchiveGroup(g: VenueGroup) {
    setArchivePending({ kind: 'group', id: g.id, name: g.name, sessionCount: 0 })
  }

  async function confirmArchive() {
    if (!archivePending) return
    if (archivePending.kind === 'venue') await archiveVenue(archivePending.id)
    else await archiveVenueGroup(archivePending.id)
    setArchivePending(null)
    if (form.type === 'editVenue' || form.type === 'editGroup') setForm({ type: 'none' })
  }

  if (!user) return null

  return (
    <div className="flex flex-col gap-4">

      {archivePending && (
        <ArchiveConfirmDialog
          name={archivePending.name}
          sessionCount={archivePending.sessionCount}
          onConfirm={confirmArchive}
          onCancel={() => setArchivePending(null)}
        />
      )}

      {/* Venue Groups */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">Venue Groups</h2>
          <button onClick={() => setForm({ type: 'newGroup' })} className="icon-btn"><Plus size={16} /></button>
        </div>

        {form.type === 'newGroup' && (
          <VenueGroupForm userId={user.id} onSave={() => setForm({ type: 'none' })} onCancel={() => setForm({ type: 'none' })} />
        )}
        {form.type === 'editGroup' && (
          <div className="flex flex-col gap-2 mb-2">
            <VenueGroupForm initial={form.group} userId={user.id} onSave={() => setForm({ type: 'none' })} onCancel={() => setForm({ type: 'none' })} />
            <button
              onClick={() => requestArchiveGroup(form.group)}
              className="flex items-center gap-2 text-orange-400 text-sm font-medium px-1 py-1"
            >
              <Archive size={14} /> Archive this group
            </button>
          </div>
        )}

        {venueGroups.length === 0 && form.type !== 'newGroup' ? (
          <p className="text-sm text-[var(--color-text-muted)]">No venue groups yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {venueGroups.map(g => (
              <SwipeToArchive key={g.id} onArchive={() => requestArchiveGroup(g)}>
                <button onClick={() => setForm({ type: 'editGroup', group: g })} className="list-row w-full text-left">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{g.name}</p>
                    <p className="text-[10px] text-[var(--color-text-muted)] truncate">Tap to edit · Swipe to archive</p>
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-[var(--color-text-muted)]" />
                </button>
              </SwipeToArchive>
            ))}
          </ul>
        )}
      </section>

      <div className="border-t border-[var(--color-border)]" />

      {/* Venues */}
      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">Venues</h2>
          <button onClick={() => setForm({ type: 'newVenue' })} className="icon-btn"><Plus size={16} /></button>
        </div>

        {form.type === 'newVenue' && (
          <VenueForm userId={user.id} venueGroups={venueGroups} onSave={() => setForm({ type: 'none' })} onCancel={() => setForm({ type: 'none' })} />
        )}
        {form.type === 'editVenue' && (
          <div className="flex flex-col gap-2 mb-2">
            <VenueForm initial={form.venue} userId={user.id} venueGroups={venueGroups} onSave={() => setForm({ type: 'none' })} onCancel={() => setForm({ type: 'none' })} />
            <button
              onClick={() => requestArchiveVenue(form.venue)}
              className="flex items-center gap-2 text-orange-400 text-sm font-medium px-1 py-1"
            >
              <Archive size={14} /> Archive this venue
            </button>
          </div>
        )}

        {venues.length === 0 && form.type !== 'newVenue' ? (
          <p className="text-sm text-[var(--color-text-muted)]">No venues yet.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {venues.map(v => (
              <VenueRow
                key={v.id}
                venue={v}
                onEdit={() => setForm({ type: 'editVenue', venue: v })}
                onArchiveRequest={() => requestArchiveVenue(v)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
