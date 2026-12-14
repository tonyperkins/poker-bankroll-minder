import { useState, useEffect } from 'react'
import { QuickTip } from './QuickTip'
import { useLocalSave } from '@/hooks/useLocalSave'
import { PlusCircle, CheckCircle, Receipt } from 'lucide-react'
import { addEntry, addExpense, closeTournament } from '@/hooks/useSessions'
import { formatCurrency, formatDuration } from '@/lib/utils'
import { parseCents } from '@/lib/money'
import type { TournamentSession, TournamentEntryType, ExpenseType } from '@/types'
import { cn } from '@/lib/utils'

function useLiveTimer(startedAt: string) {
  const [elapsed, setElapsed] = useState(() =>
    (Date.now() - new Date(startedAt).getTime()) / 1000 / 60 / 60
  )
  useEffect(() => {
    const interval = setInterval(() => {
      setElapsed((Date.now() - new Date(startedAt).getTime()) / 1000 / 60 / 60)
    }, 30_000)
    return () => clearInterval(interval)
  }, [startedAt])
  return elapsed
}

const EXPENSE_TYPES: { value: ExpenseType; label: string }[] = [
  { value: 'tips', label: 'Tips' },
  { value: 'food_drink', label: 'Food & Drink' },
  { value: 'transportation', label: 'Transportation' },
  { value: 'other', label: 'Other' },
]

const ENTRY_TYPES: { value: TournamentEntryType; label: string }[] = [
  { value: 'reentry', label: 'Re-entry' },
  { value: 'rebuy', label: 'Rebuy' },
  { value: 'addon', label: 'Add-on' },
]

interface ActiveTournamentCardProps {
  session: TournamentSession
}

export function ActiveTournamentCard({ session }: ActiveTournamentCardProps) {
  const elapsed = useLiveTimer(session.startedAt)
  const totalEntries = session.entries.reduce((s, e) => s + e.amount, 0)

  const [showEntry, setShowEntry] = useState(false)
  const [showExpense, setShowExpense] = useState(false)
  const [showClose, setShowClose] = useState(false)

  const [entryType, setEntryType] = useState<TournamentEntryType>('reentry')
  const [entryAmount, setEntryAmount] = useState('')
  const [expenseType, setExpenseType] = useState<ExpenseType>('tips')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseNotes, setExpenseNotes] = useState('')
  const [payout, setPayout] = useState('')
  const [place, setPlace] = useState('')
  const [closeNotes, setCloseNotes] = useState('')
  const { saving, save, error } = useLocalSave()

  async function handleEntry(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseCents(entryAmount)
    if (!amount || amount <= 0) return
    if (!await save(() => addEntry(session.id, entryType, amount))) return
    setEntryAmount('')
    setShowEntry(false)
  }

  async function handleExpense(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseCents(expenseAmount)
    if (!amount || amount <= 0) return
    if (!await save(() => addExpense(session.id, { type: expenseType, amount, notes: expenseNotes || undefined }))) return
    setExpenseAmount('')
    setExpenseNotes('')
    setShowExpense(false)
  }

  async function handleClose(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseCents(payout)
    if (amount === null || amount < 0) return
    const placeNum = place ? Number(place) : undefined
    await save(() => closeTournament(session.id, amount, placeNum, closeNotes))
  }

  const totalExpenses = session.expenses.reduce((s, e) => s + e.amount, 0)
  const previewProfit = (parseCents(payout) ?? 0) - totalEntries

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-accent)] bg-[var(--color-surface)] p-4">
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[var(--color-green)] animate-pulse" />
            <span className="text-xs font-medium text-[var(--color-green)]">Live Tournament</span>
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums">{formatDuration(elapsed)}</p>
          {session.tournamentName && (
            <p className="text-xs text-[var(--color-text-muted)]">{session.tournamentName}</p>
          )}
        </div>
        <div className="text-right">
          <p className="text-xs text-[var(--color-text-muted)]">Total in</p>
          <p className="text-lg font-semibold">{formatCurrency(totalEntries)}</p>
        </div>
      </div>

      {/* Entry list */}
      {session.entries.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {session.entries.map((entry) => (
            <span key={entry.id} className="rounded-full bg-[var(--color-surface-raised)] px-2 py-0.5 text-xs text-[var(--color-text-muted)]">
              <span className="capitalize">{entry.type}</span> {formatCurrency(entry.amount)}
            </span>
          ))}
        </div>
      )}

      {/* Inline forms */}
      {showEntry && (
        <form onSubmit={handleEntry} className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <select value={entryType} onChange={e => setEntryType(e.target.value as TournamentEntryType)} className="input">
              {ENTRY_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
              <input autoFocus type="number" min="0.01" step="0.01" placeholder="Amount" value={entryAmount}
                onChange={e => setEntryAmount(e.target.value)} className="input" style={{ paddingLeft: '1.75rem' }} />
            </div>
          </div>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="btn-primary flex-1">Add Entry</button>
            <button type="button" onClick={() => setShowEntry(false)} className="btn-secondary px-3">✕</button>
          </div>
        </form>
      )}

      {showExpense && (
        <form onSubmit={handleExpense} className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <select value={expenseType} onChange={e => setExpenseType(e.target.value as ExpenseType)} className="input">
              {EXPENSE_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
              <input autoFocus type="number" min="0.01" step="0.01" placeholder="Amount" value={expenseAmount}
                onChange={e => setExpenseAmount(e.target.value)} className="input" style={{ paddingLeft: '1.75rem' }} />
            </div>
          </div>
          <input placeholder="Notes (optional)" value={expenseNotes} onChange={e => setExpenseNotes(e.target.value)} className="input" />
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="btn-primary flex-1">Add Expense</button>
            <button type="button" onClick={() => setShowExpense(false)} className="btn-secondary px-3">✕</button>
          </div>
        </form>
      )}

      {showClose && (
        <form onSubmit={handleClose} className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">Payout</label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
                <input autoFocus type="number" min="0" step="0.01" placeholder="0" value={payout}
                  onChange={e => setPayout(e.target.value)} className="input" style={{ paddingLeft: '1.75rem' }} />
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label className="text-xs font-medium text-[var(--color-text-muted)]">Place (optional)</label>
              <input type="number" min="1" step="1" placeholder="e.g. 12" value={place}
                onChange={e => setPlace(e.target.value)} className="input" />
            </div>
          </div>
          {payout !== '' && (
            <div className={cn(
              'rounded-lg px-3 py-2 text-sm font-medium',
              previewProfit >= 0
                ? 'bg-green-950/40 text-[var(--color-green)]'
                : 'bg-red-950/40 text-[var(--color-red)]'
            )}>
              {previewProfit >= 0 ? '+' : ''}{formatCurrency(previewProfit)}
            </div>
          )}
          <input placeholder="Notes (optional)" value={closeNotes} onChange={e => setCloseNotes(e.target.value)} className="input" />
          <div className="flex gap-2">
            <button type="submit" disabled={saving || payout === ''} className="btn-primary flex-1">Enter Result</button>
            <button type="button" onClick={() => setShowClose(false)} className="btn-secondary px-3">✕</button>
          </div>
        </form>
      )}

      {/* Actions */}
      {!showEntry && !showExpense && !showClose && (
        <div className="flex flex-col gap-2">
          <QuickTip key={session.id} session={session} save={save} saving={saving} />
          <div className="grid grid-cols-3 gap-2">
            <button onClick={() => setShowEntry(true)} className="live-action">
              <PlusCircle size={18} />
              Entry
            </button>
            <button onClick={() => setShowExpense(true)} className="live-action">
              <Receipt size={18} />
              Expense
            </button>
            <button onClick={() => setShowClose(true)} className="live-action">
              <CheckCircle size={18} />
              Result
            </button>
          </div>
        </div>
      )}
      {/* Expenses */}
      {totalExpenses > 0 && (
        <p className="text-xs text-[var(--color-text-muted)]">
          Expenses: {formatCurrency(totalExpenses)}
        </p>
      )}
    </div>
  )
}
