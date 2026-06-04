import { useState } from 'react'
import { BottomNav, type NavTab } from '@/components/BottomNav'
import { SessionsPage } from '@/pages/SessionsPage'
import { AnalyticsPage } from '@/pages/AnalyticsPage'
import { ToolsPage } from '@/pages/ToolsPage'
import { SettingsPage } from '@/pages/SettingsPage'
import { SignInPage } from '@/pages/SignInPage'
import { TransactionsPage } from '@/pages/TransactionsPage'
import { useAuth } from '@/lib/auth'
import { SyncProvider } from '@/lib/SyncContext'
import { useVenues } from '@/hooks/useVenues'
import { AddSessionFAB } from '@/pages/sessions/AddSessionFAB'
import { NewSessionSheet } from '@/pages/sessions/NewSessionSheet'
import { NewPlayedSessionSheet } from '@/pages/sessions/NewPlayedSessionSheet'
import { db } from '@/lib/db'
import { saveTransaction } from '@/hooks/useTransactions'
import { parseCents } from '@/lib/money'
import { generateUUID } from '@/lib/uuid'
import { PWAUpdatePrompt } from '@/components/PWAUpdatePrompt'
import {
  X, Palette, MapPin, Gamepad2, UserCircle2, FolderDown,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useTheme, THEME_LABELS } from '@/hooks/useTheme'
import { FilterProvider } from '@/lib/FilterContext'

export interface QuickRecordFeeModalProps {
  type: 'time_purchase' | 'membership'
  onClose: () => void
}

function QuickRecordFeeModal({ type, onClose }: QuickRecordFeeModalProps) {
  const { user } = useAuth()
  const [amount, setAmount] = useState('')
  const [notes, setNotes] = useState('')
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0])
  const venues = useVenues()
  const [venueId, setVenueId] = useState('')
  const [saving, setSaving] = useState(false)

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

    setSaving(true)
    const occurredAt = new Date(date + 'T12:00:00').toISOString()

    try {
      await saveTransaction({
        id: generateUUID(),
        userId: user.id,
        type,
        amount: parsedAmount,
        venueId: venueId || undefined,
        occurredAt,
        notes: notes || undefined,
      })
      onClose()
    } catch (err) {
      console.error(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative flex flex-col gap-4 rounded-t-2xl border-t border-white/10 bg-[#13131A] p-6 pb-10 animate-in slide-in-from-bottom duration-200">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-white capitalize">
            Quick Purchase {type === 'time_purchase' ? 'Time' : 'Membership'}
          </h2>
          <button onClick={onClose} className="text-[#D4D4D8] hover:text-white"><X size={18} /></button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Amount Paid ($)</label>
            <input
              type="number" step="0.01" required autoFocus
              value={amount} onChange={e => setAmount(e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none font-bold"
              placeholder="0.00"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Date</label>
            <input
              type="date" required
              value={date} onChange={e => setDate(e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Venue</label>
            <select
              value={venueId} onChange={e => setVenueId(e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
            >
              <option value="">No Venue</option>
              {venues.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Notes</label>
            <input
              type="text"
              value={notes} onChange={e => setNotes(e.target.value)}
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 focus:border-[#00A3FF] outline-none"
              placeholder="e.g. 10 hours bulk buy"
            />
          </div>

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

// ── Drawer item types ─────────────────────────────────────────────────────────

type SettingsSection = 'venues' | 'games' | 'account' | 'backup'

const SETTINGS_ITEMS: {
  section: SettingsSection
  label: string
  description: string
  icon: LucideIcon
  color: string
}[] = [
  { section: 'venues',  label: 'Venues',         description: 'Clubs & card rooms',    icon: MapPin,       color: 'text-[#F59E0B]' },
  { section: 'games',   label: 'Game Configs',    description: 'Stakes & game types',   icon: Gamepad2,     color: 'text-[#10B981]' },
  { section: 'account', label: 'Account',         description: 'Sign-in & profile',     icon: UserCircle2,  color: 'text-[#00A3FF]' },
  { section: 'backup',  label: 'Import / Export', description: 'Backup & restore data', icon: FolderDown,   color: 'text-[#A78BFA]' },
]

// ── App ───────────────────────────────────────────────────────────────────────

function App() {
  const { user, loading } = useAuth()
  const [tab, setTab] = useState<NavTab>('home')
  const { theme, cycleTheme } = useTheme()

  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [isFabOpen, setIsFabOpen] = useState(false)

  // Settings page + which sub-section to open
  const [settingsSection, setSettingsSection] = useState<SettingsSection | undefined>(undefined)
  const [showSettings, setShowSettings] = useState(false)

  // Quick entry sheets
  const [showActiveSheet, setShowActiveSheet] = useState(false)
  const [showPlayedSheet, setShowPlayedSheet] = useState(false)
  const [quickFeeType, setQuickFeeType] = useState<'time_purchase' | 'membership' | null>(null)

  function openSettings(section?: SettingsSection) {
    setSettingsSection(section)
    setShowSettings(true)
    setIsDrawerOpen(false)
  }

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

      {/* ── Hamburger Drawer ────────────────────────────────────────────── */}
      {isDrawerOpen && (
        <>
          <div
            className="absolute inset-0 z-40 bg-black/60"
            onClick={() => setIsDrawerOpen(false)}
          />
          <div className="absolute top-0 bottom-0 left-0 w-72 z-50 bg-[#0D0D14] border-r border-white/5 flex flex-col shadow-2xl animate-in slide-in-from-left duration-200">

            {/* Drawer header */}
            <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-white/5">
              <div>
                <p className="text-base font-bold text-white tracking-tight">Poker Bankroll Minder</p>
                <p className="text-[10px] text-[#A1A1AA] font-semibold uppercase tracking-widest mt-0.5">Settings &amp; preferences</p>
              </div>
              <button
                onClick={() => setIsDrawerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#D4D4D8] hover:text-white hover:bg-white/5 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* Settings section shortcuts */}
            <div className="flex flex-col gap-0.5 p-3 flex-1 overflow-y-auto">
              <p className="text-[9px] font-bold text-[#3F3F46] uppercase tracking-widest px-2 pt-1 pb-2">Settings</p>
              {SETTINGS_ITEMS.map(item => {
                const Icon = item.icon
                return (
                  <button
                    key={item.section}
                    onClick={() => openSettings(item.section)}
                    className="flex items-center gap-3 w-full rounded-xl px-3 py-3 text-left hover:bg-white/5 transition-colors group"
                  >
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 shrink-0">
                      <Icon size={16} className={item.color} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white leading-tight">{item.label}</p>
                      <p className="text-[10px] text-[#A1A1AA] leading-tight mt-0.5">{item.description}</p>
                    </div>
                    <span className="text-[#3F3F46] ml-auto group-hover:text-[#D4D4D8] transition-colors">›</span>
                  </button>
                )
              })}

              {/* Divider */}
              <div className="h-px bg-white/5 my-2" />

              {/* Theme */}
              <button
                onClick={cycleTheme}
                className="flex items-center gap-3 w-full rounded-xl px-3 py-3 text-left hover:bg-white/5 transition-colors"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5 shrink-0">
                  <Palette size={16} className="text-[#00A3FF]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white leading-tight">Theme</p>
                  <p className="text-[10px] text-[#A1A1AA] leading-tight mt-0.5">{THEME_LABELS[theme]}</p>
                </div>
                <span className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-wide">Cycle</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* ── Hamburger trigger interceptor ───────────────────────────────── */}
      <div
        onClickCapture={(e) => {
          const btn = e.target as HTMLElement
          const isHamburger =
            btn.closest('.icon-btn') &&
            btn.closest('.icon-btn')?.querySelector('svg')?.getAttribute('class')?.includes('menu')
          if (isHamburger) {
            e.stopPropagation()
            e.preventDefault()
            setIsDrawerOpen(true)
          }
        }}
        className="flex-1 overflow-hidden flex flex-col"
      >
        <main className="flex-1 overflow-y-auto pb-20">
          {tab === 'home'     && <AnalyticsPage />}
          {tab === 'sessions' && <SessionsPage
            showActiveSheet={showActiveSheet}
            setShowActiveSheet={setShowActiveSheet}
            showPlayedSheet={showPlayedSheet}
            setShowPlayedSheet={setShowPlayedSheet}
          />}
          {tab === 'fees'     && <TransactionsPage onClose={() => setTab('home')} />}
          {tab === 'tools'    && <ToolsPage />}
        </main>
      </div>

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

      {/* ── Settings overlay (slide from right) ─────────────────────────── */}
      {showSettings && (
        <SettingsPage
          initialSection={settingsSection}
          onClose={() => setShowSettings(false)}
        />
      )}

      <BottomNav active={tab} onChange={setTab} onFabClick={() => setIsFabOpen(o => !o)} />

      <PWAUpdatePrompt />
    </div>
  )
}

function AppWithSync() {
  return (
    <SyncProvider>
      <FilterProvider>
        <App />
      </FilterProvider>
    </SyncProvider>
  )
}

export default AppWithSync
