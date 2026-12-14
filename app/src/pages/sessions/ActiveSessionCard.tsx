import { useState, useEffect } from 'react'
import { useLocalSave } from '@/hooks/useLocalSave'
import { PlusCircle, CheckCircle, Receipt } from 'lucide-react'
import { addBuyIn, addExpense, removeExpense, closeCashSession } from '@/hooks/useSessions'
import { formatCurrency, formatDuration } from '@/lib/utils'
import { parseCents } from '@/lib/money'
import type { CashSession, ExpenseType } from '@/types'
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

interface ActiveSessionCardProps {
  session: CashSession
}

export function ActiveSessionCard({ session }: ActiveSessionCardProps) {
  const elapsed = useLiveTimer(session.startedAt)
  const totalBuyIns = session.buyIns.reduce((s, b) => s + b.amount, 0)
  const tips = session.expenses.filter(e => e.type === 'tips')
  const tipTotal = tips.reduce((s, e) => s + e.amount, 0)

  const [showBuyIn, setShowBuyIn] = useState(false)
  const [showExpense, setShowExpense] = useState(false)
  const [showClose, setShowClose] = useState(false)

  const [buyInAmount, setBuyInAmount] = useState('')
  const [expenseType, setExpenseType] = useState<ExpenseType>('tips')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseNotes, setExpenseNotes] = useState('')
  const [cashOut, setCashOut] = useState('')
  const [closeNotes, setCloseNotes] = useState('')
  const { saving, save, error } = useLocalSave()

  async function handleBuyIn(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseCents(buyInAmount)
    if (!amount || amount <= 0) return
    if (!await save(() => addBuyIn(session.id, amount))) return
    setBuyInAmount('')
    setShowBuyIn(false)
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

  async function handleQuickTip(dollars: number) {
    if (saving) return
    await save(() => addExpense(session.id, { type: 'tips', amount: dollars * 100, notes: undefined }))
  }

  async function handleClose(e: React.FormEvent) {
    e.preventDefault()
    const amount = parseCents(cashOut)
    if (amount === null || amount < 0) return
    await save(() => closeCashSession(session.id, amount, closeNotes))
  }


  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--color-accent)] bg-[var(--color-surface)] p-4">
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[var(--color-green)] animate-pulse" />
            <span className="text-xs font-medium text-[var(--color-green)]">Live Session</span>
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums">{formatDuration(elapsed)}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-[var(--color-text-muted)]">Total in</p>
          <p className="text-lg font-semibold">{formatCurrency(totalBuyIns)}</p>
        </div>
      </div>

      {/* Buy-in list */}
      {session.buyIns.length > 1 && (
        <div className="flex flex-wrap gap-1">
          {session.buyIns.map((b, i) => (
            <span key={i} className="rounded-full bg-[var(--color-surface-raised)] px-2 py-0.5 text-xs text-[var(--color-text-muted)]">
              {formatCurrency(b.amount)}
            </span>
          ))}
        </div>
      )}

      {/* Expenses — compact inline pills */}
      {session.expenses.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {session.expenses.map((exp, i) => (
            <div key={exp.id ?? i} className="flex items-center gap-1.5 rounded-full bg-[var(--color-surface-raised)] border border-white/8 pl-3.5 pr-2 py-1.5">
              <span className="text-xs font-semibold text-white">{formatCurrency(exp.amount)}</span>
              <button
                type="button"
                disabled={saving}
                onClick={() => save(() => removeExpense(session.id, exp.id))}
                className="flex items-center justify-center w-4 h-4 rounded-full text-[var(--color-text-muted)] hover:text-[var(--color-red)] transition-colors text-[11px] leading-none"
                aria-label="Delete expense"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Inline forms */}
      {showBuyIn && (
        <form onSubmit={handleBuyIn} className="flex gap-2">
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
            <input autoFocus type="number" min="0.01" step="0.01" placeholder="Amount" value={buyInAmount}
              onChange={e => setBuyInAmount(e.target.value)} className="input" style={{ paddingLeft: '1.75rem' }} />
          </div>
          <button type="submit" disabled={saving} className="btn-primary px-4">Add</button>
          <button type="button" onClick={() => setShowBuyIn(false)} className="btn-secondary px-3">✕</button>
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
          <div className="flex flex-col gap-1">
            <label className="text-xs font-medium text-[var(--color-text-muted)]">Cash out amount</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]">$</span>
              <input autoFocus type="number" min="0" step="0.01" placeholder="0" value={cashOut}
                onChange={e => setCashOut(e.target.value)} className="input" style={{ paddingLeft: '1.75rem' }} />
            </div>
          </div>
          {cashOut !== '' && (
            <div className={cn(
              'rounded-lg px-3 py-2 text-sm font-medium',
              (parseCents(cashOut) ?? 0) - totalBuyIns >= 0
                ? 'bg-green-950/40 text-[var(--color-green)]'
                : 'bg-red-950/40 text-[var(--color-red)]'
            )}>
              {(parseCents(cashOut) ?? 0) - totalBuyIns >= 0 ? '+' : ''}
              {formatCurrency((parseCents(cashOut) ?? 0) - totalBuyIns)}
            </div>
          )}
          <input placeholder="Notes (optional)" value={closeNotes} onChange={e => setCloseNotes(e.target.value)} className="input" />
          <div className="flex gap-2">
            <button type="submit" disabled={saving || cashOut === ''} className="btn-primary flex-1">Close Session</button>
            <button type="button" onClick={() => setShowClose(false)} className="btn-secondary px-3">✕</button>
          </div>
        </form>
      )}

      {/* Actions */}
      {!showBuyIn && !showExpense && !showClose && (
        <div className="flex flex-col gap-2">

          {/* Quick tip pills */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex gap-1 flex-wrap">
              {[1, 2, 3, 4, 5, 10].map(d => (
                <button
                  key={d}
                  type="button"
                  disabled={saving}
                  onClick={() => handleQuickTip(d)}
                  className="rounded-lg bg-[#00A3FF]/10 border border-[#00A3FF]/20 text-[#00A3FF] text-[16px] font-bold px-2.5 py-1 hover:bg-[#00A3FF]/20 active:scale-95 transition-all disabled:opacity-40"
                >
                  ${d}
                </button>
              ))}
            </div>
            {tipTotal > 0 && (
              <span className="text-xs font-semibold text-[var(--color-text-muted)] shrink-0 tabular-nums">
                {tips.length}× · {formatCurrency(tipTotal)}
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button onClick={() => setShowBuyIn(true)} className="btn-secondary flex flex-col items-center gap-1 py-3 text-xs">
              <PlusCircle size={18} />
              Rebuy
            </button>
            <button onClick={() => setShowExpense(true)} className="btn-secondary flex flex-col items-center gap-1 py-3 text-xs">
              <Receipt size={18} />
              Expense
            </button>
            <button onClick={() => setShowClose(true)} className="btn-secondary flex flex-col items-center gap-1 py-3 text-xs">
              <CheckCircle size={18} />
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
