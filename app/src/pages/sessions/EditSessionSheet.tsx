import { useState } from 'react'
import { X, Trash2, Check } from 'lucide-react'
import { closeCashSession, closeTournament, addBuyIn, addExpense, removeBuyIn, updateBuyIn, updateSessionTimes, updateExpenseAmount, removeExpense, softDeleteSession } from '@/hooks/useSessions'
import { formatCurrency, formatDuration } from '@/lib/utils'
import { parseCents, centsToInput } from '@/lib/money'
import { sessionDurationHours } from '@/types'
import type { CashSession, TournamentSession, ExpenseType, Session } from '@/types'
import { cn } from '@/lib/utils'

function toDatetimeLocal(iso: string) {
  const d = new Date(iso)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromDatetimeLocal(local: string) {
  return new Date(local).toISOString()
}

const EXPENSE_TYPES: { value: ExpenseType; label: string }[] = [
  { value: 'food_drink', label: 'Food & Drink' },
  { value: 'tips', label: 'Tips' },
  { value: 'transportation', label: 'Transportation' },
  { value: 'other', label: 'Other' },
]

interface EditSessionSheetProps {
  session: Session
  venueName?: string
  gameLabel?: string
  onClose: () => void
}

export function EditSessionSheet({ session, venueName, gameLabel, onClose }: EditSessionSheetProps) {
  // If the session is a tournament, parse values safely
  const isCash = session.kind === 'cash'
  const cashSession = session as CashSession
  const tournSession = session as TournamentSession

  const duration = sessionDurationHours(session)
  const totalBuyIns = isCash
    ? cashSession.buyIns.reduce((s, b) => s + b.amount, 0)
    : tournSession.entries.reduce((s, e) => s + e.amount, 0)
  const totalExpenses = session.expenses.reduce((s, e) => s + e.amount, 0)

  const cashOutVal = isCash ? cashSession.cashOut : tournSession.payout?.amount
  const profit = cashOutVal !== undefined ? cashOutVal - totalBuyIns : null

  const [cashOut, setCashOut] = useState(centsToInput(cashOutVal))
  const [place, setPlace] = useState<string>(tournSession.payout?.place?.toString() ?? '')
  const [notes, setNotes] = useState(session.notes ?? '')
  const [saving, setSaving] = useState(false)
  const [showConfirmDelete, setShowConfirmDelete] = useState(false)

  // Datetime editing
  const [startedAt, setStartedAt] = useState(toDatetimeLocal(session.startedAt))
  const [endedAt, setEndedAt] = useState(session.endedAt ? toDatetimeLocal(session.endedAt) : '')
  const [editingTime, setEditingTime] = useState(false)

  // Buy-in management
  const [buyInAmount, setBuyInAmount] = useState('')
  const [showBuyInForm, setShowBuyInForm] = useState(false)
  const [editingBuyInIndex, setEditingBuyInIndex] = useState<number | null>(null)
  const [editingBuyInValue, setEditingBuyInValue] = useState('')

  // Expense management
  const [expenseType, setExpenseType] = useState<ExpenseType>('food_drink')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseNotes, setExpenseNotes] = useState('')
  const [showExpenseForm, setShowExpenseForm] = useState(false)
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null)
  const [editingExpenseAmount, setEditingExpenseAmount] = useState('')

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseCents(cashOut)
    if (amount === null || amount < 0) return
    setSaving(true)
    if (editingTime) {
      await updateSessionTimes(session.id, fromDatetimeLocal(startedAt), endedAt ? fromDatetimeLocal(endedAt) : session.endedAt ?? '')
      setEditingTime(false)
    }
    if (isCash) {
      await closeCashSession(session.id, amount, notes || undefined)
    } else {
      await closeTournament(session.id, amount, place ? parseInt(place, 10) : undefined, notes || undefined)
    }
    setSaving(false)
    onClose()
  }

  async function handleDeleteConfirm() {
    setSaving(true)
    await softDeleteSession(session.id)
    setSaving(false)
    onClose()
  }

  async function handleSaveTimes() {
    setSaving(true)
    await updateSessionTimes(session.id, fromDatetimeLocal(startedAt), endedAt ? fromDatetimeLocal(endedAt) : session.endedAt ?? '')
    setEditingTime(false)
    setSaving(false)
  }

  async function handleAddBuyIn(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseCents(buyInAmount)
    if (!amount || amount <= 0) return
    setSaving(true)
    await addBuyIn(session.id, amount)
    setBuyInAmount('')
    setShowBuyInForm(false)
    setSaving(false)
  }

  async function handleUpdateBuyIn(index: number) {
    const amount = parseCents(editingBuyInValue)
    if (!amount || amount <= 0) return
    setSaving(true)
    await updateBuyIn(session.id, index, amount)
    setEditingBuyInIndex(null)
    setSaving(false)
  }

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseCents(expenseAmount)
    if (!amount || amount <= 0) return
    setSaving(true)
    await addExpense(session.id, { type: expenseType, amount, notes: expenseNotes || undefined })
    setExpenseAmount('')
    setExpenseNotes('')
    setShowExpenseForm(false)
    setSaving(false)
  }

  async function handleUpdateExpenseAmount(expenseId: string) {
    const amount = parseCents(editingExpenseAmount)
    if (!amount || amount <= 0) return
    setSaving(true)
    await updateExpenseAmount(session.id, expenseId, amount)
    setEditingExpenseId(null)
    setSaving(false)
  }

  async function handleRemoveExpense(expenseId: string) {
    await removeExpense(session.id, expenseId)
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative flex flex-col gap-4 overflow-y-auto rounded-t-2xl border-t border-[var(--color-border)] bg-[var(--color-surface)] p-6 pb-10 max-h-[90dvh]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">Edit Session</h2>
            <p className="text-xs text-[var(--color-text-muted)]">{venueName} · {gameLabel}</p>
          </div>
          <button onClick={onClose} className="icon-btn"><X size={18} /></button>
        </div>

        {/* Summary stats */}
        <div className="grid grid-cols-3 gap-2 rounded-xl bg-[var(--color-surface-raised)] p-3 text-center">
          <div>
            <p className="text-xs text-[var(--color-text-muted)]">Duration</p>
            <p className="text-sm font-semibold">{duration !== null ? formatDuration(duration) : '—'}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--color-text-muted)]">Total in</p>
            <p className="text-sm font-semibold">{formatCurrency(totalBuyIns)}</p>
          </div>
          <div>
            <p className="text-xs text-[var(--color-text-muted)]">Result</p>
            <p className={cn('text-sm font-semibold', profit === null ? '' : profit >= 0 ? 'text-[var(--color-green)]' : 'text-[var(--color-red)]')}>
              {profit !== null ? `${profit >= 0 ? '+' : ''}${formatCurrency(profit)}` : '—'}
            </p>
          </div>
        </div>

        {/* Date / Time */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">Date & Time</p>
            <button onClick={() => setEditingTime(v => !v)} className="text-xs text-[var(--color-accent)]">
              {editingTime ? 'Cancel' : 'Edit'}
            </button>
          </div>
          {editingTime ? (
            <div className="flex flex-col gap-2">
              <div className="flex flex-col gap-1">
                <label className="text-xs text-[var(--color-text-muted)]">Started</label>
                <input type="datetime-local" value={startedAt} onChange={e => setStartedAt(e.target.value)} className="input" />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs text-[var(--color-text-muted)]">Ended</label>
                <input type="datetime-local" value={endedAt} onChange={e => setEndedAt(e.target.value)} className="input" />
              </div>
              <button onClick={handleSaveTimes} disabled={saving} className="btn-primary">Save Times</button>
            </div>
          ) : (
            <div className="rounded-lg bg-[var(--color-surface-raised)] px-3 py-2 text-sm">
              <div className="flex justify-between">
                <span className="text-[var(--color-text-muted)]">Start</span>
                <span>{new Date(session.startedAt).toLocaleString()}</span>
              </div>
              {session.endedAt && (
                <div className="flex justify-between mt-1">
                  <span className="text-[var(--color-text-muted)]">End</span>
                  <span>{new Date(session.endedAt).toLocaleString()}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Buy-ins / Tournament Entries */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">
              {isCash ? 'Buy-ins' : 'Entries'}
            </p>
            {isCash && (
              <button onClick={() => setShowBuyInForm(v => !v)} className="text-xs text-[var(--color-accent)]">+ Add</button>
            )}
          </div>
          {isCash && showBuyInForm && (
            <form onSubmit={handleAddBuyIn} className="flex gap-2 mb-2">
              <div className="relative flex-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
                <input autoFocus type="number" min="1" step="1" placeholder="Amount"
                  value={buyInAmount} onChange={e => setBuyInAmount(e.target.value)}
                  className="input" style={{ paddingLeft: '1.75rem' }} />
              </div>
              <button type="submit" disabled={saving} className="btn-primary px-4">Add</button>
              <button type="button" onClick={() => setShowBuyInForm(false)} className="btn-secondary px-3">✕</button>
            </form>
          )}
          <ul className="flex flex-col gap-1">
            {isCash ? (
              cashSession.buyIns.map((b, i) => (
                <li key={i} className="rounded-lg bg-[var(--color-surface-raised)] px-3 py-2 text-sm">
                  {editingBuyInIndex === i ? (
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
                        <input autoFocus type="number" min="1" step="1"
                          value={editingBuyInValue} onChange={e => setEditingBuyInValue(e.target.value)}
                          className="input" style={{ paddingLeft: '1.75rem' }} />
                      </div>
                      <button onClick={() => handleUpdateBuyIn(i)} disabled={saving} className="btn-primary px-3">
                        <Check size={14} />
                      </button>
                      <button onClick={() => setEditingBuyInIndex(null)} className="btn-secondary px-3">✕</button>
                      <button onClick={() => removeBuyIn(session.id, i)} className="icon-btn text-[var(--color-red)]">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      className="flex w-full items-center justify-between"
                      onClick={() => { setEditingBuyInIndex(i); setEditingBuyInValue(centsToInput(b.amount)) }}
                    >
                      <span>{formatCurrency(b.amount)}</span>
                      <span className="text-xs text-[var(--color-text-muted)]">tap to edit</span>
                    </button>
                  )}
                </li>
              ))
            ) : (
              tournSession.entries.map((entry, i) => (
                <li key={entry.id ?? i} className="flex justify-between rounded-lg bg-[var(--color-surface-raised)] px-3 py-2 text-sm">
                  <span className="capitalize text-[var(--color-text-muted)]">{entry.type}</span>
                  <span>{formatCurrency(entry.amount)}</span>
                </li>
              ))
            )}
          </ul>
        </div>

        {/* Expenses */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <p className="text-xs font-semibold text-[var(--color-text-muted)] uppercase tracking-wider">
              Expenses {totalExpenses > 0 && `· ${formatCurrency(totalExpenses)}`}
            </p>
            <button onClick={() => setShowExpenseForm(v => !v)} className="text-xs text-[var(--color-accent)]">+ Add</button>
          </div>
          {showExpenseForm && (
            <form onSubmit={handleAddExpense} className="flex flex-col gap-2 mb-2">
              <div className="grid grid-cols-2 gap-2">
                <select value={expenseType} onChange={e => setExpenseType(e.target.value as ExpenseType)} className="input">
                  {EXPENSE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
                </select>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
                  <input autoFocus type="number" min="0" step="1" placeholder="Amount"
                    value={expenseAmount} onChange={e => setExpenseAmount(e.target.value)}
                    className="input" style={{ paddingLeft: '1.75rem' }} />
                </div>
              </div>
              <input placeholder="Notes (optional)" value={expenseNotes} onChange={e => setExpenseNotes(e.target.value)} className="input" />
              <div className="flex gap-2">
                <button type="submit" disabled={saving} className="btn-primary flex-1">Add</button>
                <button type="button" onClick={() => setShowExpenseForm(false)} className="btn-secondary px-3">✕</button>
              </div>
            </form>
          )}
          {session.expenses.length > 0 && (
            <ul className="flex flex-col gap-1">
              {session.expenses.map(e => (
                <li key={e.id} className="rounded-lg bg-[var(--color-surface-raised)] px-3 py-2 text-sm">
                  {editingExpenseId === e.id ? (
                    <div className="flex items-center gap-2">
                      <span className="capitalize text-[var(--color-text-muted)] flex-1">{e.type.replace('_', ' ')}</span>
                      <div className="relative">
                        <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)] text-xs">$</span>
                        <input autoFocus type="number" min="0" step="1"
                          value={editingExpenseAmount} onChange={ev => setEditingExpenseAmount(ev.target.value)}
                          className="input w-20 text-sm" style={{ paddingLeft: '1.25rem' }} />
                      </div>
                      <button onClick={() => handleUpdateExpenseAmount(e.id)} disabled={saving} className="icon-btn text-[var(--color-green)]">
                        <Check size={14} />
                      </button>
                      <button onClick={() => setEditingExpenseId(null)} className="icon-btn">✕</button>
                      <button onClick={() => handleRemoveExpense(e.id)} className="icon-btn text-[var(--color-red)]">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      className="flex w-full items-center justify-between"
                      onClick={() => { setEditingExpenseId(e.id); setEditingExpenseAmount(centsToInput(e.amount)) }}
                    >
                      <span className="capitalize text-[var(--color-text-muted)]">{e.type.replace('_', ' ')}</span>
                      <div className="flex items-center gap-2">
                        <span>{formatCurrency(e.amount)}</span>
                        <span className="text-xs text-[var(--color-text-muted)]">tap to edit</span>
                      </div>
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Cash out / payout + notes */}
        <form onSubmit={handleSave} className="flex flex-col gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">{isCash ? 'Cash out' : 'Payout'}</label>
            <div className="relative">
              <span className="absolute left-2 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
              <input type="number" min="0" step="1" placeholder="0"
                value={cashOut} onChange={e => setCashOut(e.target.value)}
                className="input" style={{ paddingLeft: '1.75rem' }} />
            </div>
          </div>
          {!isCash && (
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">Finishing Place (optional)</label>
              <input type="number" min="1" step="1" placeholder="e.g. 12"
                value={place} onChange={e => setPlace(e.target.value)}
                className="input" />
            </div>
          )}
          <input placeholder="Notes (optional)" value={notes} onChange={e => setNotes(e.target.value)} className="input" />
          <div className="flex gap-2.5">
            <button type="submit" disabled={saving} className="btn-primary flex-1">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-secondary flex-1"
            >
              Cancel
            </button>
          </div>

          {showConfirmDelete ? (
            <div className="flex items-center gap-3 mt-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/20 w-full animate-in fade-in duration-200">
              <span className="text-xs text-[var(--color-red)] font-medium flex-1">Delete this session permanently?</span>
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
              <Trash2 size={14} /> Delete this session
            </button>
          )}
        </form>
      </div>
    </div>
  )
}
