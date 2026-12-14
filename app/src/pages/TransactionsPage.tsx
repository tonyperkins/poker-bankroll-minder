import { useState } from 'react'
import { useTransactions, saveTransaction, softDeleteTransaction } from '@/hooks/useTransactions'
import { useVenues } from '@/hooks/useVenues'
import { formatCurrency } from '@/lib/utils'
import { localDate } from '@/lib/calendar'
import { parseCents, centsToInput } from '@/lib/money'
import { Calendar, Trash2, Clock, CreditCard, Receipt, X } from 'lucide-react'
import type { LocalFinancialTransaction } from '@/lib/db'

// ── Edit Sheet ────────────────────────────────────────────────────────────────

interface EditSheetProps {
  tx: LocalFinancialTransaction
  onClose: () => void
}

function EditTransactionSheet({ tx, onClose }: EditSheetProps) {
  const venues = useVenues()
  const [type, setType] = useState<'membership' | 'time_purchase'>(tx.type)
  const [amount, setAmount] = useState(centsToInput(tx.amount))
  const [date, setDate] = useState(localDate(new Date(tx.occurredAt)))
  const [venueId, setVenueId] = useState(tx.venueId ?? '')
  const [notes, setNotes] = useState(tx.notes ?? '')
  const [periodStart, setPeriodStart] = useState(tx.periodStart ? localDate(new Date(tx.periodStart)) : '')
  const [periodEnd, setPeriodEnd] = useState(tx.periodEnd ? localDate(new Date(tx.periodEnd)) : '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [showConfirmDelete, setShowConfirmDelete] = useState(false)

  const venueName = venues.find(v => v.id === tx.venueId)?.name ?? 'General'

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    const parsedAmount = parseCents(amount)
    if (parsedAmount === null || parsedAmount <= 0) return
    setSaving(true)
    try {
      await saveTransaction({
        ...tx,
        type,
        amount: parsedAmount,
        venueId: venueId || undefined,
        occurredAt: new Date(date + 'T12:00:00').toISOString(),
        notes: notes || undefined,
        periodStart: type === 'membership' && periodStart
          ? new Date(periodStart + 'T12:00:00').toISOString()
          : undefined,
        periodEnd: type === 'membership' && periodEnd
          ? new Date(periodEnd + 'T12:00:00').toISOString()
          : undefined,
      }, tx.updatedAt)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the fee.')
    } finally {
      setSaving(false)
    }
  }

  async function handleDeleteConfirm() {
    setSaving(true)
    try {
      await softDeleteTransaction(tx)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the fee.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative flex flex-col gap-4 overflow-y-auto rounded-t-2xl border-t border-[var(--color-border)] bg-[var(--color-surface)] p-6 pb-10 max-h-[90dvh]">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">Edit Fee</h2>
            <p className="text-xs text-[var(--color-text-muted)]">
              {tx.type === 'membership' ? 'Membership' : 'Time Purchase'} · {venueName}
            </p>
          </div>
          <button onClick={onClose} className="icon-btn"><X size={18} /></button>
        </div>

        <form onSubmit={handleSave} className="flex flex-col gap-3">

          {error && <p role="alert" className="text-red-400">{error}</p>}

          {/* Type */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Type</label>
            <div className="grid grid-cols-2 gap-2">
              {(['membership', 'time_purchase'] as const).map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setType(t)}
                  className={`rounded-xl py-2.5 text-xs font-bold transition-all border ${
                    type === t
                      ? 'bg-[var(--color-accent)]/15 border-[var(--color-accent)]/40 text-[var(--color-accent)]'
                      : 'bg-[var(--color-surface-raised)] border-[var(--color-border)] text-[var(--color-text-muted)]'
                  }`}
                >
                  {t === 'membership' ? 'Membership' : 'Time Purchase'}
                </button>
              ))}
            </div>
          </div>

          {/* Amount */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Amount</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
              <input
                type="number" step="0.01" required autoFocus
                value={amount} onChange={e => setAmount(e.target.value)}
                className="input" style={{ paddingLeft: '1.75rem' }}
                placeholder="0.00"
              />
            </div>
          </div>

          {/* Date */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Date</label>
            <input
              type="date" required value={date} onChange={e => setDate(e.target.value)}
              className="input"
            />
          </div>

          {/* Venue */}
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Venue</label>
            <select
              value={venueId} onChange={e => setVenueId(e.target.value)}
              className="input"
            >
              <option value="">No Venue</option>
              {venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>

          {/* Membership period (conditional) */}
          {type === 'membership' && (
            <div className="grid grid-cols-2 gap-2">
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-[var(--color-text-muted)]">Period Start</label>
                <input
                  type="date" value={periodStart} onChange={e => setPeriodStart(e.target.value)}
                  className="input"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-[var(--color-text-muted)]">Period End</label>
                <input
                  type="date" value={periodEnd} onChange={e => setPeriodEnd(e.target.value)}
                  className="input"
                />
              </div>
            </div>
          )}

          {/* Notes */}
          <input
            type="text" placeholder="Notes (optional)"
            value={notes} onChange={e => setNotes(e.target.value)}
            className="input"
          />

          {/* Save / Cancel */}
          <div className="flex gap-2.5">
            <button type="submit" disabled={saving} className="btn-primary flex-1">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" onClick={onClose} className="btn-secondary flex-1">
              Cancel
            </button>
          </div>

          {/* Delete */}
          {showConfirmDelete ? (
            <div className="flex items-center gap-3 mt-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/20 w-full animate-in fade-in duration-200">
              <span className="text-xs text-[var(--color-red)] font-medium flex-1">Delete this fee record permanently?</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfirmDelete(false)}
                  className="rounded-lg border border-white/10 text-white font-bold text-xs px-3 py-1.5 bg-white/5 hover:bg-white/10 active:scale-95 transition-all"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDeleteConfirm}
                  disabled={saving}
                  className="rounded-lg bg-[var(--color-red)] text-white font-bold text-xs px-3 py-1.5 hover:bg-[var(--color-red)]/90 active:scale-95 transition-all"
                >
                  {saving ? 'Deleting…' : 'Delete'}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowConfirmDelete(true)}
              className="flex items-center gap-2 text-[var(--color-red)] text-sm font-medium px-1 py-1 mt-2 self-start hover:text-[var(--color-red)]/80 transition-colors"
            >
              <Trash2 size={14} /> Delete this fee
            </button>
          )}
        </form>
      </div>
    </div>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

interface TransactionsPageProps {
  onClose: () => void
}

export function TransactionsPage({ onClose }: TransactionsPageProps) {
  void onClose // retained for tab/overlay API compatibility; unused in tab context
  const transactions = useTransactions()
  const venues = useVenues()
  const [editingTx, setEditingTx] = useState<LocalFinancialTransaction | null>(null)

  function getVenueName(id?: string) {
    return venues.find(v => v.id === id)?.name ?? 'General'
  }

  const totalSpend = transactions.reduce((sum, tx) => sum + (tx.amount || 0), 0)

  const membershipTotal = transactions
    .filter(t => t.type === 'membership')
    .reduce((sum, t) => sum + (t.amount || 0), 0)
  const timePurchaseTotal = transactions
    .filter(t => t.type === 'time_purchase')
    .reduce((sum, t) => sum + (t.amount || 0), 0)

  // Group by month
  type TxRow = typeof transactions[0]
  const grouped = transactions.reduce<Record<string, TxRow[]>>((acc, tx) => {
    const d = new Date(tx.occurredAt)
    const key = d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
    ;(acc[key] ??= []).push(tx)
    return acc
  }, {})
  const months = Object.keys(grouped).sort((a, b) => {
    return new Date(grouped[b][0].occurredAt).getTime() - new Date(grouped[a][0].occurredAt).getTime()
  })

  return (
    <div className="flex flex-col bg-[var(--color-background)] min-h-full">

      <div className="flex-1 pb-6">

        {/* ── KPI strip ───────────────────────────────────────────────── */}
        <div className="px-4 pt-4 pb-2">
          <div className="rounded-2xl bg-[#13131A] border border-white/5 overflow-hidden">
            {/* Total */}
            <div className="px-5 pt-4 pb-3 border-b border-white/5">
              <div className="flex items-center justify-between mb-1">
                <p className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-widest">Total Fees Spent</p>
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/8">
                  <Receipt size={11} className="text-[#D4D4D8]" />
                  <span className="text-[11px] font-bold text-[#D4D4D8]">{transactions.length}</span>
                </div>
              </div>
              <p className="text-3xl font-extrabold tracking-tight text-[#F87171]">
                {formatCurrency(totalSpend)}
              </p>
            </div>
            {/* Breakdown row */}
            <div className="grid grid-cols-2 divide-x divide-white/5">
              <div className="px-5 py-3 flex items-center gap-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#7C3AED]/15 shrink-0">
                  <CreditCard size={13} className="text-[#7C3AED]" />
                </div>
                <div>
                  <p className="text-[9px] font-bold text-[#A1A1AA] uppercase tracking-wide">Memberships</p>
                  <p className="text-sm font-extrabold text-white">{formatCurrency(membershipTotal)}</p>
                </div>
              </div>
              <div className="px-5 py-3 flex items-center gap-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0EA5E9]/15 shrink-0">
                  <Clock size={13} className="text-[#0EA5E9]" />
                </div>
                <div>
                  <p className="text-[9px] font-bold text-[#A1A1AA] uppercase tracking-wide">Time</p>
                  <p className="text-sm font-extrabold text-white">{formatCurrency(timePurchaseTotal)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Fee History ─────────────────────────────────────────────── */}
        <div className="flex flex-col gap-5 px-4 pt-4">
          <h2 className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-widest">Fee History</h2>

          {transactions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center">
              <Receipt size={28} className="text-[#3F3F46] mx-auto mb-3" />
              <p className="text-sm font-semibold text-[#D4D4D8]">No fees recorded yet</p>
              <p className="text-xs text-[#3F3F46] mt-1">Add club memberships or time purchases to track here.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {months.map(month => (
                <div key={month} className="flex flex-col gap-2">
                  {/* Month header */}
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-widest">{month}</span>
                    <span className="text-[10px] font-bold text-[#52525B] tabular-nums">
                      {grouped[month].length}
                    </span>
                    <div className="flex-1 h-px bg-white/5" />
                    <span className="text-[10px] font-bold text-[#A1A1AA]">
                      {formatCurrency(grouped[month].reduce((s, t) => s + (t.amount || 0), 0))}
                    </span>
                  </div>

                  {/* Rows — tappable to edit */}
                  {grouped[month].map(tx => {
                    const isMembership = tx.type === 'membership'
                    const amountVal = tx.amount || 0
                    const venueName = getVenueName(tx.venueId)
                    const day = new Date(tx.occurredAt).toLocaleDateString(undefined, {
                      month: 'short', day: 'numeric',
                    })

                    const periodLabel = (() => {
                      if (!isMembership || !tx.periodStart) return null
                      const fmt = (s: string) =>
                        new Date(s).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })
                      return tx.periodEnd
                        ? `${fmt(tx.periodStart)} – ${fmt(tx.periodEnd)}`
                        : fmt(tx.periodStart)
                    })()

                    return (
                      <button
                        key={tx.id}
                        onClick={() => setEditingTx(tx)}
                        className="flex items-center gap-3 rounded-xl bg-[#13131A] border border-white/5 px-4 py-3 transition-colors hover:bg-[#18181f] active:scale-[0.99] text-left w-full"
                      >
                        {/* Icon */}
                        <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl
                          ${isMembership ? 'bg-[#7C3AED]/15' : 'bg-[#0EA5E9]/15'}`}>
                          {isMembership
                            ? <CreditCard size={16} className="text-[#7C3AED]" />
                            : <Clock size={16} className="text-[#0EA5E9]" />
                          }
                        </div>

                        {/* Info */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-base font-bold text-white leading-tight whitespace-nowrap">
                              {isMembership ? 'Membership' : 'Time Purchase'}
                            </span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md
                              bg-white/5 border border-white/8 text-[#D4D4D8] leading-tight truncate max-w-[120px]">
                              {venueName}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <Calendar size={11} className="text-[#A1A1AA] shrink-0" />
                            <span className="text-xs text-[#D4D4D8]">{day}</span>
                            {periodLabel && (
                              <>
                                <span className="text-[#3F3F46] text-xs">·</span>
                                <span className="text-xs text-[#A1A1AA]">{periodLabel}</span>
                              </>
                            )}
                          </div>
                          {tx.notes && (
                            <p className="text-xs text-[#A1A1AA] italic mt-0.5 truncate">{tx.notes}</p>
                          )}
                        </div>

                        {/* Amount */}
                        <span className="text-lg font-extrabold text-[#F87171] tabular-nums shrink-0">
                          −{formatCurrency(amountVal)}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {editingTx && (
        <EditTransactionSheet tx={editingTx} onClose={() => setEditingTx(null)} />
      )}
    </div>
  )
}
