import { useTransactions } from '@/hooks/useTransactions'
import { useVenues } from '@/hooks/useVenues'
import { db } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import { formatCurrency } from '@/lib/utils'
import { Calendar, Trash2, ArrowLeft } from 'lucide-react'

interface TransactionsPageProps {
  onClose: () => void
}

export function TransactionsPage({ onClose }: TransactionsPageProps) {
  const transactions = useTransactions()
  const venues = useVenues()

  async function handleDelete(txId: string) {
    if (!confirm('Are you sure you want to delete this fee record?')) return
    await db.financialTransactions.delete(txId)
    await supabase.from('financial_transactions').delete().eq('id', txId)
  }

  function getVenueName(id?: string) {
    return venues.find(v => v.id === id)?.name ?? 'General'
  }

  // Calculate sum aggregates
  const totalSpend = transactions.reduce((sum, tx) => {
    const amt = (tx as any).amount || 0
    return sum + amt
  }, 0)

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--color-background)] animate-in slide-in-from-bottom duration-250">
      {/* Header */}
      <div className="flex items-center gap-3 p-5 border-b border-white/5">
        <button 
          onClick={onClose}
          className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-white transition-colors"
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 className="text-lg font-bold text-white leading-tight">Club Fees Ledger</h1>
          <p className="text-[10px] font-semibold text-[#A1A1AA] uppercase tracking-wider">
            All memberships and time purchases
          </p>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-6 pb-28">
        {/* KPI Stats overview */}
        <div className="rounded-2xl bg-[#13131A] p-5 border border-white/5 shadow-md flex items-center justify-between">
          <div>
            <p className="text-xs font-bold text-[#71717A] uppercase tracking-wider">Total Fees Spent</p>
            <p className="text-2xl font-extrabold tracking-tight mt-1 text-[#F87171]">
              {formatCurrency(totalSpend)}
            </p>
          </div>
          <div className="rounded-xl bg-[#1C1C24] p-3 text-xs font-bold text-[#A1A1AA] border border-white/5">
            {transactions.length} Transactions
          </div>
        </div>

        {/* Transactions Log List */}
        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-bold text-[#71717A] uppercase tracking-wider">
            Fee History
          </h2>

          {transactions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/10 p-8 text-center bg-[#13131A]">
              <p className="text-sm text-[#71717A]">No club fees or memberships recorded yet.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {transactions.map(tx => {
                const amountVal = (tx as any).amount || 0
                const isMembership = tx.type === 'membership'
                const formattedDate = new Date(tx.occurredAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })

                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between rounded-2xl border border-white/5 bg-[#13131A] p-4.5 transition-all hover:bg-[#1C1C24]"
                  >
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-white">
                          {isMembership ? 'Membership Fee' : 'Time Purchase'}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#1C1C24] border border-white/5 text-[#A1A1AA]">
                          {getVenueName(tx.venueId)}
                        </span>
                      </div>

                      <div className="flex flex-col gap-0.5">
                        <div className="text-xs text-[#71717A] flex flex-wrap items-center gap-1">
                          <Calendar size={11} />
                          <span>{formattedDate}</span>
                          {isMembership && (tx as any).periodStart && (
                            <span className="text-[10px] text-[#A1A1AA]">
                              ({new Date((tx as any).periodStart).toLocaleDateString(undefined, { month: '2-digit', year: '2-digit' })} - {new Date((tx as any).periodEnd).toLocaleDateString(undefined, { month: '2-digit', year: '2-digit' })})
                            </span>
                          )}
                        </div>
                        {tx.notes && (
                          <p className="text-xs italic text-[#A1A1AA] font-medium mt-0.5">
                            "{tx.notes}"
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      <span className="text-base font-extrabold text-[#F87171]">
                        -{formatCurrency(amountVal)}
                      </span>
                      <button
                        onClick={() => handleDelete(tx.id)}
                        className="text-[#71717A] hover:text-red-400 transition-colors p-1"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
