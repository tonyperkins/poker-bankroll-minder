import { useState } from 'react'
import { ArrowLeft, BarChart2, Wrench, MapPin, Gamepad2, FolderDown, Palette, UserCircle2, LogOut, ChevronRight, type LucideIcon } from 'lucide-react'
import { useTheme, THEME_LABELS } from '@/hooks/useTheme'
import { useAuth } from '@/lib/auth'
import { VenuesTab } from './settings/VenuesTab'
import { GameConfigsTab } from './settings/GameConfigsTab'
import { AccountTab } from './settings/AccountTab'
import { BackupTab } from './settings/BackupTab'
import { AnalyticsDetailPage } from './AnalyticsDetailPage'
import { ToolsPage } from './ToolsPage'

type Section = 'analytics' | 'tools' | 'venues' | 'games' | 'backup' | 'account'

interface SectionConfig {
  id: Section
  label: string
  description: string
  icon: LucideIcon
  color: string
}

const ANALYTICS_SECTION: SectionConfig = {
  id: 'analytics', label: 'Analytics', description: 'Profit breakdowns by venue, game & stake',
  icon: BarChart2, color: 'text-[#00A3FF]',
}

const DATA_SECTIONS: SectionConfig[] = [
  { id: 'venues',  label: 'Venues',         description: 'Manage clubs & card rooms',    icon: MapPin,       color: 'text-[#F59E0B]' },
  { id: 'games',   label: 'Game Configs',   description: 'Stakes & game types',           icon: Gamepad2,     color: 'text-[#10B981]' },
  { id: 'backup',  label: 'Import / Export',description: 'Export sessions or import legacy CSV',         icon: FolderDown,   color: 'text-[#A78BFA]' },
]

const TOOLS_SECTION: SectionConfig = {
  id: 'tools', label: 'Poker Tools', description: 'Odds calculator, deal analysis & M-ratio',
  icon: Wrench, color: 'text-[#F97316]',
}

const ACCOUNT_SECTION: SectionConfig = {
  id: 'account', label: 'Account', description: 'Sign-in & sync',
  icon: UserCircle2, color: 'text-[#00A3FF]',
}

// ── Row component ──────────────────────────────────────────────────────────────

function MenuRow({ section, onOpen }: { section: SectionConfig; onOpen: () => void }) {
  const Icon = section.icon
  return (
    <button
      onClick={onOpen}
      className="flex items-center gap-3 w-full px-4 py-3.5 text-left hover:bg-white/5 transition-colors"
    >
      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 shrink-0">
        <Icon size={17} className={section.color} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-white leading-tight">{section.label}</p>
        <p className="text-[11px] text-[#A1A1AA] mt-0.5 leading-tight">{section.description}</p>
      </div>
      <ChevronRight size={16} className="text-[#3F3F46] shrink-0" />
    </button>
  )
}

// ── Sub-section shell (header + content) ─────────────────────────────────────

interface SubPageProps {
  label: string
  description: string
  onBack: () => void
  children: React.ReactNode
}

function SubPage({ label, description, onBack, children }: SubPageProps) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--color-background)] animate-in slide-in-from-right duration-200">
      <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/5 bg-[#0D0D14] shrink-0">
        <button
          onClick={onBack}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-white transition-colors shrink-0"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-base font-bold text-white leading-tight tracking-tight">{label}</h1>
          <p className="text-[10px] font-semibold text-[#A1A1AA] uppercase tracking-widest">{description}</p>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto pb-10">
        <div className="p-4">{children}</div>
      </div>
    </div>
  )
}

// ── Main MorePage ─────────────────────────────────────────────────────────────

export function MorePage() {
  const { theme, cycleTheme } = useTheme()
  const { signOut } = useAuth()
  const [section, setSection] = useState<Section | null>(null)

  // Analytics uses its own full-screen component (needs FilterBar + chart)
  if (section === 'analytics') {
    return <AnalyticsDetailPage onClose={() => setSection(null)} />
  }

  // Tools uses its own full-screen component
  if (section === 'tools') {
    return (
      <SubPage label="Poker Tools" description="Odds · Deal · M-Ratio" onBack={() => setSection(null)}>
        <ToolsPage embedded />
      </SubPage>
    )
  }

  if (section) {
    const configs: Record<Exclude<Section, 'analytics' | 'tools'>, { label: string; description: string; content: React.ReactNode }> = {
      venues:  { label: 'Venues',         description: 'Manage clubs and card rooms', content: <VenuesTab /> },
      games:   { label: 'Game Configs',   description: 'Stakes and game types',        content: <GameConfigsTab /> },
      backup:  { label: 'Import / Export',description: 'Export sessions or import legacy CSV',      content: <BackupTab /> },
      account: { label: 'Account',        description: 'Sign-in and sync',             content: <AccountTab /> },
    }
    const cfg = configs[section as keyof typeof configs]
    return (
      <SubPage label={cfg.label} description={cfg.description} onBack={() => setSection(null)}>
        {cfg.content}
      </SubPage>
    )
  }

  // ── More menu list ────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col bg-[var(--color-background)] min-h-full pb-24">

      <div className="flex flex-col gap-4 px-4 pt-4">

        {/* Analytics */}
        <section>
          <p className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-widest mb-2 px-1">Analytics</p>
          <div className="rounded-2xl bg-[#13131A] border border-white/5 overflow-hidden">
            <MenuRow section={ANALYTICS_SECTION} onOpen={() => setSection('analytics')} />
          </div>
        </section>

        {/* Tools */}
        <section>
          <p className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-widest mb-2 px-1">Tools</p>
          <div className="rounded-2xl bg-[#13131A] border border-white/5 overflow-hidden">
            <MenuRow section={TOOLS_SECTION} onOpen={() => setSection('tools')} />
          </div>
        </section>

        {/* Data management */}
        <section>
          <p className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-widest mb-2 px-1">Data Management</p>
          <div className="rounded-2xl bg-[#13131A] border border-white/5 overflow-hidden divide-y divide-white/5">
            {DATA_SECTIONS.map(s => (
              <MenuRow key={s.id} section={s} onOpen={() => setSection(s.id)} />
            ))}
          </div>
        </section>

        {/* Personalization */}
        <section>
          <p className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-widest mb-2 px-1">Personalization</p>
          <div className="rounded-2xl bg-[#13131A] border border-white/5 overflow-hidden">
            <button
              onClick={cycleTheme}
              className="flex items-center gap-3 w-full px-4 py-3.5 text-left hover:bg-white/5 transition-colors"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 shrink-0">
                <Palette size={17} className="text-[#00A3FF]" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-white leading-tight">Theme</p>
                <p className="text-[11px] text-[#A1A1AA] mt-0.5 leading-tight">{THEME_LABELS[theme]}</p>
              </div>
              <span className="text-[10px] font-bold text-[#52525B] uppercase tracking-wide shrink-0">Cycle</span>
            </button>
          </div>
        </section>

        {/* App settings */}
        <section>
          <p className="text-[10px] font-bold text-[#A1A1AA] uppercase tracking-widest mb-2 px-1">App Settings</p>
          <div className="rounded-2xl bg-[#13131A] border border-white/5 overflow-hidden divide-y divide-white/5">
            <MenuRow section={ACCOUNT_SECTION} onOpen={() => setSection('account')} />
            <button
              onClick={signOut}
              className="flex items-center gap-3 w-full px-4 py-3.5 text-left hover:bg-white/5 transition-colors"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-red-500/10 shrink-0">
                <LogOut size={17} className="text-red-400" />
              </div>
              <p className="text-sm font-semibold text-red-400 leading-tight">Sign Out</p>
            </button>
          </div>
        </section>

        {/* App version footer */}
        <p className="text-center text-[10px] text-[#3F3F46] pt-2">Poker Bankroll Minder</p>
      </div>
    </div>
  )
}
