import { useState } from 'react'
import { VenuesTab } from './settings/VenuesTab'
import { GameConfigsTab } from './settings/GameConfigsTab'
import { AccountTab } from './settings/AccountTab'
import { BackupTab } from './settings/BackupTab'
import { cn } from '@/lib/utils'

type SettingsTab = 'venues' | 'games' | 'account' | 'backup'

const tabs: { id: SettingsTab; label: string }[] = [
  { id: 'venues', label: 'Venues' },
  { id: 'games', label: 'Games' },
  { id: 'account', label: 'Account' },
  { id: 'backup', label: 'Import/Export' },
]

export function SettingsPage() {
  const [tab, setTab] = useState<SettingsTab>('venues')

  return (
    <div className="flex flex-col">
      <div className="flex border-b border-[var(--color-border)] overflow-x-auto scrollbar-none shrink-0">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={cn(
              'shrink-0 px-4 py-3 text-sm font-medium transition-colors border-b-2 -mb-px whitespace-nowrap',
              tab === t.id
                ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                : 'border-transparent text-[var(--color-text-muted)]'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="p-4">
        {tab === 'venues' && <VenuesTab />}
        {tab === 'games' && <GameConfigsTab />}
        {tab === 'account' && <AccountTab />}
        {tab === 'backup' && <BackupTab />}
      </div>
    </div>
  )
}
