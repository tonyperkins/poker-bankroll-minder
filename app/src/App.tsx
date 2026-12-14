import { useState } from 'react'
import { BottomNav, type NavTab } from '@/components/BottomNav'
import { SessionsPage } from '@/pages/SessionsPage'
import { AnalyticsPage } from '@/pages/AnalyticsPage'
import { MorePage } from '@/pages/MorePage'
import { SignInPage } from '@/pages/SignInPage'
import { TransactionsPage } from '@/pages/TransactionsPage'
import { useAuth } from '@/lib/auth'
import { SyncProvider } from '@/lib/SyncContext'
import { useVenues } from '@/hooks/useVenues'
import { AddSessionFAB } from '@/pages/sessions/AddSessionFAB'
import { NewSessionSheet } from '@/pages/sessions/NewSessionSheet'
import { NewPlayedSessionSheet } from '@/pages/sessions/NewPlayedSessionSheet'
import { db } from '@/lib/db'
import { useLocalSave } from '@/hooks/useLocalSave'
import { saveTransaction } from '@/hooks/useTransactions'
import { localDate } from '@/lib/calendar'
import { parseCents } from '@/lib/money'
import { generateUUID } from '@/lib/uuid'
import { PWAUpdatePrompt } from '@/components/PWAUpdatePrompt'
import { X } from 'lucide-react'
import { FilterProvider } from '@/lib/FilterContext'

export interface QuickRecordFeeModalProps {
  type: 'time_purchase' | 'membership'
  onClose: () => void
}

function QuickRecordFeeModal({ type, onClose }: QuickRecordFeeModalProps) {
  const { user } = useAuth()
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [date, setDate] = useState(() => localDate(new Date()))
  const venues = useVenues()
  const [venueId, setVenueId] = useState('')
  const { saving, save, error } = useLocalSave()

  // Load last used venue from previous transactions
  useState(() => {
    if (user) {
      db.financialTransactions
        .where('userId')
        .equals(user.id)
        .reverse()
        .sortBy('occurredAt')
        .then(txs => {
          const lastTxWithVenue = txs.find(t => t.venueId)
          if (lastTxWithVenue?.venueId) setVenueId(lastTxWithVenue.venueId)
        })
        .catch(err => console.error('Error loading last used venue for fees:', err))
    }
  })

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    const parsedAmount = parseCents(amount)
    if (parsedAmount === null || parsedAmount <= 0) return

    const saved = await save(() => saveTransaction({
      id: generateUUID(),
      userId: user.id,
      type,
      amount: parsedAmount,
      venueId: venueId || undefined,
      occurredAt: new Date(date + 'T12:00:00').toISOString(),
      notes: notes || undefined,
    }))
    if (saved) onClose()
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative flex flex-col gap-4 rounded-t-2xl border-t border-white/10 bg-[#13131A] p-6 pb-10 animate-in slide-in-from-bottom duration-200">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white capitalize">
            Quick Purchase {type === 'time_purchase' ? 'Time' : 'Membership'}
          </h2>
          <button onClick={onClose} className="text-[#71717A] hover:text-white"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Amount Paid ($)</label>
            <input
              type="number" step="0.01" required autoFocus
              value={amount} onChange={e => setAmount(e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none font-bold"
              placeholder="0.00"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Date</label>
            <input
              type="date" required
              value={date} onChange={e => setDate(e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Venue</label>
            <select
              value={venueId} onChange={e => setVenueId(e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
            >
              <option value="">No Venue</option>
              {venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#71717A] uppercase tracking-wider">Notes</label>
            <input
              type="text"
              value={notes} onChange={e => setNotes(e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              placeholder="e.g. 10 hours bulk buy"
            />
          </div>

          {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
          <button
            type="submit" disabled={saving}
            className="w-full rounded-xl bg-[#00A3FF] hover:bg-[#008CE0] py-3 text-xs font-bold text-white transition-all disabled:opacity-50 mt-1"
          >
            {saving ? 'Recording...' : 'Record Transaction'}
          </button>
        </form>
      </div>
    </div>
  )
}

// ── App ───────────────────────────────────────────────────────────────────────

function App() {
  const { user, loading } = useAuth()
  const [tab, setTab] = useState<NavTab>('home')

  const [isFabOpen, setIsFabOpen] = useState(false)

  // Quick entry sheets
  const [showActiveSheet, setShowActiveSheet] = useState(false)
  const [showPlayedSheet, setShowPlayedSheet] = useState(false)
  const [quickFeeType, setQuickFeeType] = useState<'time_purchase' | 'membership' | null>(null)

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-[var(--color-accent)] border-t-transparent" />
      </div>
    )
  }

  if (!user) return <SignInPage />

  return (
    <div className="flex h-full flex-col bg-[var(--color-background)] relative">

      <main className="flex-1 overflow-y-auto pb-20">
        {tab === 'home'     && <AnalyticsPage />}
        {tab === 'sessions' && <SessionsPage />}
        {tab === 'fees'     && <TransactionsPage onClose={() => setTab('home')} />}
        {tab === 'more'     && <MorePage />}
      </main>

      {/* ── FAB ─────────────────────────────────────────────────────────── */}
      <AddSessionFAB
        onNewActiveSession={() => setShowActiveSheet(true)}
        onNewPlayedSession={() => setShowPlayedSheet(true)}
        onPurchaseTime={() => setQuickFeeType('time_purchase')}
        onPurchaseMembership={() => setQuickFeeType('membership')}
        isOpen={isFabOpen}
        onToggle={() => setIsFabOpen(o => !o)}
      />

      {/* ── Modal sheets ─────────────────────────────────────────────────── */}
      {showActiveSheet && <NewSessionSheet onClose={() => setShowActiveSheet(false)} />}
      {showPlayedSheet && <NewPlayedSessionSheet onClose={() => setShowPlayedSheet(false)} />}
      {quickFeeType && (
        <QuickRecordFeeModal type={quickFeeType} onClose={() => setQuickFeeType(null)} />
      )}

      <BottomNav active={tab} onChange={setTab} onFabClick={() => setIsFabOpen(o => !o)} />

      <PWAUpdatePrompt />
    </div>
  )
}

function AppWithSync() {
  const { user } = useAuth()
  return (
    <SyncProvider key={user?.id}>
      <FilterProvider>
        <App />
      </FilterProvider>
    </SyncProvider>
  )
}

export default AppWithSync
