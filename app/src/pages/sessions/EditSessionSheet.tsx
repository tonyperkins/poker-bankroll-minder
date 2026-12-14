import { useState } from 'react'
import { X, Trash2, Check } from 'lucide-react'
import { saveSessionDraft, softDeleteSession } from '@/hooks/useSessions'
import { generateUUID } from '@/lib/uuid'
import { formatCurrency, formatDuration } from '@/lib/utils'
import { parseCents, centsToInput } from '@/lib/money'
import { sessionDurationHours } from '@/types'
import type { ExpenseType, Session } from '@/types'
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
  { value: 'tips', label: 'Tips' },
  { value: 'food_drink', label: 'Food & Drink' },
  { value: 'transportation', label: 'Transportation' },
  { value: 'other', label: 'Other' },
]

interface EditSessionSheetProps {
  session: Session
  venueName?: string
  gameLabel?: string
  onClose: () => void
}

export function EditSessionSheet({ session: original, venueName, gameLabel, onClose }: EditSessionSheetProps) {
  const [session, setSession] = useState(original)
  const [error, setError] = useState('')
  const isCash = session.kind === 'cash'
  const investments = isCash ? session.buyIns : session.entries
  const duration = sessionDurationHours(session)
  const totalBuyIns = investments.reduce((s, b) => s + b.amount, 0)
  const totalExpenses = session.expenses.reduce((s, e) => s + e.amount, 0)

  const [cashOut, setCashOut] = useState(centsToInput(isCash ? session.cashOut : session.payout?.amount))
  const result = parseCents(cashOut)
  const profit = result === null ? null : result - totalBuyIns
  const [place, setPlace] = useState(isCash ? '' : session.payout?.place?.toString() ?? '')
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
  const [expenseType, setExpenseType] = useState<ExpenseType>('tips')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseNotes, setExpenseNotes] = useState('')
  const [showExpenseForm, setShowExpenseForm] = useState(false)
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null)
  const [editingExpenseAmount, setEditingExpenseAmount] = useState('')

  function draftTimes() {
    if (!startedAt || !endedAt) {
      setError('Enter both start and end times.')
      return null
    }
    // Preserve seconds and timezone offset when the minute field was untouched.
    const start = startedAt === toDatetimeLocal(session.startedAt) ? session.startedAt : fromDatetimeLocal(startedAt)
    const end = session.endedAt && endedAt === toDatetimeLocal(session.endedAt) ? session.endedAt : fromDatetimeLocal(endedAt)
    if (Date.parse(end) < Date.parse(start)) {
      setError('End time cannot be before start time.')
      return null
    }
    setError('')
    return { startedAt: start, endedAt: end }
  }

  async function commit(write: () => Promise<void>) {
    setSaving(true)
    try {
      await write()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the session.')
      setSaving(false)
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault()
    if (result === null || result < 0) return setError('Enter a valid result, including 0 for a bust.')
    if (editingBuyInIndex !== null || editingExpenseId || showBuyInForm || showExpenseForm) {
      return setError('Finish or cancel the open amount editor first.')
    }
    const times = draftTimes()
    if (!times) return
    const fields = { ...times, notes: notes || undefined }
    return commit(() => saveSessionDraft(isCash
      ? { ...session, ...fields, cashOut: result }
      : { ...session, ...fields, payout: { amount: result, place: place ? Number(place) : undefined } }))
  }

  function handleDeleteConfirm() {
    return commit(() => softDeleteSession(original.id, original.updatedAt))
  }

  function handleAddBuyIn(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseCents(buyInAmount)
    if (!amount || amount <= 0 || !isCash) return
    const item = { id: generateUUID(), amount, occurredAt: session.endedAt ?? session.startedAt }
    setSession({ ...session, buyIns: [...session.buyIns, item] })
    setBuyInAmount('')
    setShowBuyInForm(false)
    setError('')
  }

  function handleUpdateBuyIn(index: number) {
    const amount = parseCents(editingBuyInValue)
    if (!amount || amount <= 0) return setError('Enter a positive amount.')
    setSession(isCash
      ? { ...session, buyIns: session.buyIns.map((b, i) => i === index ? { ...b, amount } : b) }
      : { ...session, entries: session.entries.map((b, i) => i === index ? { ...b, amount } : b) })
    setEditingBuyInIndex(null)
    setError('')
  }

  function handleAddExpense(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseCents(expenseAmount)
    if (!amount || amount <= 0) return
    const item = { id: generateUUID(), type: expenseType, amount, notes: expenseNotes || undefined }
    setSession({ ...session, expenses: [...session.expenses, item] })
    setExpenseAmount('')
    setExpenseNotes('')
    setShowExpenseForm(false)
    setError('')
  }

  function handleUpdateExpenseAmount(expenseId: string) {
    const amount = parseCents(editingExpenseAmount)
    if (!amount || amount <= 0) return setError('Enter a positive amount.')
    setSession({ ...session, expenses: session.expenses.map(e => e.id === expenseId ? { ...e, amount } : e) })
    setEditingExpenseId(null)
    setError('')
  }

  function handleRemoveExpense(expenseId: string) {
    setSession({ ...session, expenses: session.expenses.filter(e => e.id !== expenseId) })
    setEditingExpenseId(null)
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={saving ? undefined : onClose} />
      <div className="relative flex flex-col gap-4 overflow-y-auto rounded-t-2xl border-t border-[var(--color-border)] bg-[var(--color-surface)] p-6 pb-10 max-h-[90dvh]">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">Edit Session</h2>
            <p className="text-xs text-[var(--color-text-muted)]">{venueName} · {gameLabel}</p>
          </div>
          <button aria-label="Close editor" disabled={saving} onClick={onClose} className="icon-btn"><X size={18} /></button>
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
            <button onClick={() => {
              setStartedAt(toDatetimeLocal(session.startedAt))
              setEndedAt(session.endedAt ? toDatetimeLocal(session.endedAt) : '')
              setError('')
              setEditingTime(v => !v)
            }} className="text-xs text-[var(--color-accent)]">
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
              <button onClick={() => {
                const times = draftTimes()
                if (!times) return
                setSession({ ...session, ...times })
                setEditingTime(false)
              }} disabled={saving} className="btn-primary">Apply Times</button>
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
                <input autoFocus type="number" min="0.01" step="0.01" placeholder="Amount"
                  value={buyInAmount} onChange={e => setBuyInAmount(e.target.value)}
                  className="input" style={{ paddingLeft: '1.75rem' }} />
              </div>
              <button type="submit" disabled={saving} className="btn-primary px-4">Add</button>
              <button type="button" onClick={() => setShowBuyInForm(false)} className="btn-secondary px-3">✕</button>
            </form>
          )}
          <ul className="flex flex-col gap-1">
            {investments.map((b, i) => (
                <li key={i} className="rounded-lg bg-[var(--color-surface-raised)] px-3 py-2 text-sm">
                  {editingBuyInIndex === i ? (
                    <div className="flex gap-2">
                      <div className="relative flex-1">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
                        <input autoFocus type="number" min="0.01" step="0.01"
                          value={editingBuyInValue} onChange={e => setEditingBuyInValue(e.target.value)}
                          className="input" style={{ paddingLeft: '1.75rem' }} />
                      </div>
                      <button aria-label="Apply amount" onClick={() => handleUpdateBuyIn(i)} disabled={saving} className="btn-primary px-3">
                        <Check size={14} />
                      </button>
                      <button onClick={() => setEditingBuyInIndex(null)} className="btn-secondary px-3">✕</button>
                      <button aria-label="Remove investment"
                        disabled={isCash ? investments.length === 1 : session.entries[i].type === 'initial'}
                        onClick={() => {
                          setSession(isCash
                            ? { ...session, buyIns: session.buyIns.filter((_, j) => j !== i) }
                            : { ...session, entries: session.entries.filter((_, j) => j !== i) })
                          setEditingBuyInIndex(null)
                        }} className="icon-btn text-[var(--color-red)] disabled:opacity-30">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ) : (
                    <button
                      className="flex w-full items-center justify-between"
                      onClick={() => { setEditingBuyInIndex(i); setEditingBuyInValue(centsToInput(b.amount)) }}
                    >
                      <span>{!isCash && `${session.entries[i].type} `}{formatCurrency(b.amount)}</span>
                      <span className="text-xs text-[var(--color-text-muted)]">tap to edit</span>
                    </button>
                  )}
                </li>
              ))}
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
                  <input autoFocus type="number" min="0.01" step="0.01" placeholder="Amount"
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
                        <input autoFocus type="number" min="0.01" step="0.01"
                          value={editingExpenseAmount} onChange={ev => setEditingExpenseAmount(ev.target.value)}
                          className="input w-20 text-sm" style={{ paddingLeft: '1.25rem' }} />
                      </div>
                      <button onClick={() => handleUpdateExpenseAmount(e.id)} disabled={saving} className="icon-btn text-[var(--color-green)]">
                        <Check size={14} />
                      </button>
                      <button onClick={() => setEditingExpenseId(null)} className="icon-btn">✕</button>
                      <button aria-label="Remove expense" onClick={() => handleRemoveExpense(e.id)} className="icon-btn text-[var(--color-red)]">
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
              <input type="number" min="0" step="0.01" placeholder="0"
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
          {error && <p role="alert" className="text-sm text-[var(--color-red)]">{error}</p>}
          <div className="flex gap-2.5">
            <button type="submit" disabled={saving} className="btn-primary flex-1">
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="btn-secondary flex-1"
            >
              Cancel
            </button>
          </div>

          {showConfirmDelete ? (
            <div className="flex items-center gap-3 mt-2 px-3 py-2 rounded-xl bg-red-500/10 border border-red-500/20 w-full animate-in fade-in duration-200">
              <span className="text-xs text-[var(--color-red)] font-medium flex-1">Delete this session?</span>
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
