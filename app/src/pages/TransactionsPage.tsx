import { useTransactions, softDeleteTransaction } from '@/hooks/useTransactions'
import { useVenues } from '@/hooks/useVenues'
import { formatCurrency } from '@/lib/utils'
import { Calendar, Trash2, ArrowLeft, Clock, CreditCard, Receipt } from 'lucide-react'

interface TransactionsPageProps {
  onClose: () => void
}

export function TransactionsPage({ onClose }: TransactionsPageProps) {
  const transactions = useTransactions()
  const venues = useVenues()

  async function handleDelete(txId: string) {
    if (!confirm('Delete this fee record?')) return
    await softDeleteTransaction(txId)
  }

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
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--color-background)] animate-in slide-in-from-bottom duration-250">

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/5 bg-[#0D0D14]">
        <button
          onClick={onClose}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-white transition-colors shrink-0"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-base font-bold text-white leading-tight tracking-tight">Club Fees Ledger</h1>
          <p className="text-[10px] font-semibold text-[#52525B] uppercase tracking-widest">
            Memberships &amp; time purchases
          </p>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/5 border border-white/8">
          <Receipt size={11} className="text-[#71717A]" />
          <span className="text-[11px] font-bold text-[#71717A]">{transactions.length}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pb-24">

        {/* ── KPI strip ───────────────────────────────────────────────── */}
        <div className="px-4 pt-4 pb-2">
          <div className="rounded-2xl bg-[#13131A] border border-white/5 overflow-hidden">
            {/* Total */}
            <div className="px-5 pt-4 pb-3 border-b border-white/5">
              <p className="text-[10px] font-bold text-[#52525B] uppercase tracking-widest mb-1">Total Fees Spent</p>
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
                  <p className="text-[9px] font-bold text-[#52525B] uppercase tracking-wide">Memberships</p>
                  <p className="text-sm font-extrabold text-white">{formatCurrency(membershipTotal)}</p>
                </div>
              </div>
              <div className="px-5 py-3 flex items-center gap-2.5">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0EA5E9]/15 shrink-0">
                  <Clock size={13} className="text-[#0EA5E9]" />
                </div>
                <div>
                  <p className="text-[9px] font-bold text-[#52525B] uppercase tracking-wide">Time</p>
                  <p className="text-sm font-extrabold text-white">{formatCurrency(timePurchaseTotal)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ── Fee History ─────────────────────────────────────────────── */}
        <div className="flex flex-col gap-5 px-4 pt-4">
          <h2 className="text-[10px] font-bold text-[#52525B] uppercase tracking-widest">Fee History</h2>

          {transactions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 p-10 text-center">
              <Receipt size={28} className="text-[#3F3F46] mx-auto mb-3" />
              <p className="text-sm font-semibold text-[#71717A]">No fees recorded yet</p>
              <p className="text-xs text-[#3F3F46] mt-1">Add club memberships or time purchases to track here.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {months.map(month => (
                <div key={month} className="flex flex-col gap-2">
                  {/* Month header */}
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold text-[#52525B] uppercase tracking-widest">{month}</span>
                    <div className="flex-1 h-px bg-white/5" />
                    <span className="text-[10px] font-bold text-[#52525B]">
                      {formatCurrency(grouped[month].reduce((s, t) => s + (t.amount || 0), 0))}
                    </span>
                  </div>

                  {/* Rows */}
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
                      <div
                        key={tx.id}
                        className="flex items-center gap-3 rounded-xl bg-[#13131A] border border-white/5 px-4 py-3 transition-colors hover:bg-[#18181f]"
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
                            <span className="text-sm font-bold text-white leading-tight">
                              {isMembership ? 'Membership' : 'Time Purchase'}
                            </span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md
                              bg-white/5 border border-white/8 text-[#71717A] leading-tight truncate max-w-[120px]">
                              {venueName}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <Calendar size={10} className="text-[#52525B] shrink-0" />
                            <span className="text-[11px] text-[#71717A]">{day}</span>
                            {periodLabel && (
                              <>
                                <span className="text-[#3F3F46] text-[10px]">·</span>
                                <span className="text-[11px] text-[#52525B]">{periodLabel}</span>
                              </>
                            )}
                          </div>
                          {tx.notes && (
                            <p className="text-[11px] text-[#52525B] italic mt-0.5 truncate">{tx.notes}</p>
                          )}
                        </div>

                        {/* Amount + delete */}
                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-sm font-extrabold text-[#F87171] tabular-nums">
                            −{formatCurrency(amountVal)}
                          </span>
                          <button
                            onClick={() => handleDelete(tx.id)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#3F3F46]
                              hover:bg-red-500/10 hover:text-red-400 transition-colors"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
