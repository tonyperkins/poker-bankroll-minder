import { useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { VenuesTab } from './settings/VenuesTab'
import { GameConfigsTab } from './settings/GameConfigsTab'
import { AccountTab } from './settings/AccountTab'
import { BackupTab } from './settings/BackupTab'
import { cn } from '@/lib/utils'

type SettingsSection = 'venues' | 'games' | 'account' | 'backup'

interface SettingsPageProps {
  /** Which sub-section to open directly (from drawer shortcut) */
  initialSection?: SettingsSection
  onClose: () => void
}

const sections: { id: SettingsSection; label: string; description: string }[] = [
  { id: 'venues',  label: 'Venues',         description: 'Manage clubs and card rooms' },
  { id: 'games',   label: 'Game Configs',    description: 'Stakes and game types' },
  { id: 'account', label: 'Account',         description: 'Sign-in and profile' },
  { id: 'backup',  label: 'Import / Export', description: 'Backup and restore data' },
]

export function SettingsPage({ initialSection, onClose }: SettingsPageProps) {
  const [section, setSection] = useState<SettingsSection | null>(initialSection ?? null)
  // True when the user arrived via a drawer shortcut (no list in their back stack)
  const [deepLinked] = useState(!!initialSection)

  const current = sections.find(s => s.id === section)

  function handleBack() {
    if (!section) { onClose(); return }
    // Deep-linked directly to a section: back closes the overlay entirely
    // Browsed from the list: back returns to the list
    if (deepLinked) { onClose() } else { setSection(null) }
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[var(--color-background)] animate-in slide-in-from-right duration-250">

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/5 bg-[#0D0D14] shrink-0">
        <button
          onClick={handleBack}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 hover:bg-white/10 text-white transition-colors shrink-0"
        >
          <ArrowLeft size={18} />
        </button>
        <div className="flex-1 min-w-0">
          <h1 className="text-base font-bold text-white leading-tight tracking-tight">
            {current ? current.label : 'Settings'}
          </h1>
          {current && (
            <p className="text-[10px] font-semibold text-[#52525B] uppercase tracking-widest">
              {current.description}
            </p>
          )}
        </div>
      </div>

      {/* ── Content ─────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-y-auto pb-10">
        {!section ? (
          /* Section list */
          <div className="flex flex-col p-4 gap-2">
            <p className="text-[10px] font-bold text-[#52525B] uppercase tracking-widest px-1 pt-2 pb-1">
              App Settings
            </p>
            <div className="rounded-2xl bg-[#13131A] border border-white/5 overflow-hidden divide-y divide-white/5">
              {sections.map(s => (
                <button
                  key={s.id}
                  onClick={() => setSection(s.id)}
                  className="flex items-center justify-between w-full px-4 py-3.5 text-left hover:bg-white/5 transition-colors"
                >
                  <div>
                    <p className="text-sm font-semibold text-white">{s.label}</p>
                    <p className="text-[11px] text-[#52525B] mt-0.5">{s.description}</p>
                  </div>
                  <span className="text-[#3F3F46] text-lg leading-none ml-3">›</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* Sub-section content */
          <div className="p-4">
            {section === 'venues'  && <VenuesTab />}
            {section === 'games'   && <GameConfigsTab />}
            {section === 'account' && <AccountTab />}
            {section === 'backup'  && <BackupTab />}
          </div>
        )}
      </div>
    </div>
  )
}
