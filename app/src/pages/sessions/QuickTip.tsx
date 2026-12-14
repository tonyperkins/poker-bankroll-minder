import { useEffect, useRef, useState } from 'react'
import { ChevronDown, History, Undo2, X } from 'lucide-react'
import { addLiveTip, removeExpense } from '@/hooks/useSessions'
import type { useLocalSave } from '@/hooks/useLocalSave'
import { parseCents } from '@/lib/money'
import { cn, formatCurrency } from '@/lib/utils'
import type { Session } from '@/types'

type Props = {
  session: Session
} & Pick<ReturnType<typeof useLocalSave>, 'save' | 'saving'>

const primary = [100, 200]
const repeatGuardMs = 400
const touch = 'touch-manipulation rounded-xl font-semibold active:brightness-125 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2'
const secondary = touch + ' min-h-[48px] flex items-center justify-center gap-1 border border-[var(--color-border)] bg-[var(--color-surface-raised)] text-[15px]'

export function QuickTip({ session, save, saving }: Props) {
  const tips = session.expenses.filter(expense => expense.type === 'tips')
  const total = tips.reduce((sum, tip) => sum + tip.amount, 0)
  const last = tips[tips.length - 1]
  const [expanded, setExpanded] = useState(false)
  const [history, setHistory] = useState(false)
  const [custom, setCustom] = useState('')
  const [feedback, setFeedback] = useState<{ message: string; amount?: number }>()
  const cents = parseCents(custom)
  const blockedUntil = useRef(0)
  const removingUntil = useRef(0)

  useEffect(() => {
    if (!feedback) return
    const timer = window.setTimeout(() => setFeedback(undefined), 1400)
    return () => window.clearTimeout(timer)
  }, [feedback])

  async function record(amount: number, fromInput = false) {
    if (saving || performance.now() < blockedUntil.current) return
    blockedUntil.current = performance.now() + repeatGuardMs
    if (!await save(() => addLiveTip(session.id, amount))) {
      blockedUntil.current = 0
      return
    }
    removingUntil.current = 0
    if (fromInput) setCustom('')
    setFeedback({ amount, message: `Added ${formatCurrency(amount)}` })
    navigator.vibrate?.(20)
  }

  async function remove(id: string, amount: number, undo = false) {
    if (saving || performance.now() < removingUntil.current) return
    removingUntil.current = performance.now() + repeatGuardMs
    if (!await save(() => removeExpense(session.id, id, undo))) {
      removingUntil.current = 0
      return
    }
    blockedUntil.current = 0
    if (tips.length === 1) setHistory(false)
    setFeedback({ message: `Removed ${formatCurrency(amount)}` })
  }

  function preset(amount: number) {
    const top = primary.includes(amount)
    return (
      <button key={amount} type="button" disabled={saving} onClick={() => record(amount)}
        className={cn(touch, 'border text-[24px] tabular-nums motion-safe:transition-colors',
          top ? 'min-h-[76px] bg-[#1463CA] border-[#4289EB] text-white text-[28px]'
            : 'min-h-[64px] bg-[var(--color-surface-raised)] border-[var(--color-border)]',
          feedback?.amount === amount && 'bg-emerald-700 border-emerald-400 text-white'
        )}>
        {formatCurrency(amount)}
      </button>
    )
  }

  return (
    <section aria-label="Quick tip" className="flex flex-col gap-[10px] border-t border-[var(--color-border)] pt-[12px]">
      <div className="flex items-center justify-between gap-1 text-[16px] font-semibold">
        <h3>Quick tip</h3>
        <span className="tabular-nums">{tips.length}× · {formatCurrency(total)}</span>
      </div>
      <div className="grid grid-cols-2 gap-[12px]">
        {[...primary, 300, 500].map(preset)}
      </div>
      <div className="grid grid-cols-[1.5fr_1fr] gap-[10px]">
        <button type="button" className={secondary} aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          Other amount <ChevronDown size={16} className={expanded ? 'rotate-180' : ''} />
        </button>
        <button type="button" className={secondary} disabled={!last || saving}
          aria-label="Undo last tip" onClick={() => remove(last.id, last.amount, true)}>
          <Undo2 size={17} /> Undo
        </button>
      </div>
      {expanded && (
        <div className="grid grid-cols-2 gap-[10px]">
          {[400, 1000].map(preset)}
          <form className="col-span-2 flex gap-[10px]" onSubmit={event => {
            event.preventDefault()
            if (cents && cents > 0) void record(cents, true)
          }}>
            <input aria-label="Custom tip in dollars" inputMode="decimal" placeholder="Custom $" value={custom}
              onChange={event => setCustom(event.target.value)} disabled={saving}
              className="input min-w-0 flex-1" />
            <button type="submit" disabled={saving || !cents || cents <= 0} className={secondary + ' px-3'}>Add tip</button>
          </form>
          {custom && (!cents || cents <= 0) && (
            <p className="col-span-2 text-[14px]" role="alert">Enter a positive amount with up to two decimal places.</p>
          )}
        </div>
      )}
      <div className="flex min-h-[44px] items-center justify-between gap-1 text-[14px]">
        <span aria-live="polite" aria-atomic="true" className={feedback ? 'font-semibold text-[var(--color-green)]' : ''}>
          {feedback?.message ?? (last ? `Last tip ${formatCurrency(last.amount)}` : 'No tips yet')}
        </span>
        <button type="button" disabled={!last} aria-expanded={history && !!last}
          className="flex min-h-[44px] items-center gap-1 font-medium disabled:opacity-50" onClick={() => setHistory(!history)}>
          <History size={16} /> Tip history
        </button>
      </div>
      {history && last && (
        <ol aria-label="Tip history" className="max-h-[225px] overflow-y-auto text-[15px]">
          {tips.reverse().map((tip, index) => (
            <li key={tip.id} className="flex items-center gap-2 border-t border-[var(--color-border)]">
              <span className="tabular-nums">#{tips.length - index}</span>
              <strong>{formatCurrency(tip.amount)}</strong>
              <span className="min-w-0 flex-1 break-words">{tip.notes}</span>
              <button type="button" className="grid size-[48px] shrink-0 place-items-center" disabled={saving}
                aria-label={`Remove tip ${tips.length - index} of ${formatCurrency(tip.amount)}`}
                onClick={() => remove(tip.id, tip.amount)}>
                <X size={19} />
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
