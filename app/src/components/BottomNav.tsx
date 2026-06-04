import { Home, Clock, DollarSign, MoreHorizontal, Plus, type LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type NavTab = 'home' | 'sessions' | 'fees' | 'more'

interface BottomNavProps {
  active: NavTab
  onChange: (tab: NavTab) => void
  onFabClick: () => void
}

const leftTabs: { id: NavTab; label: string; icon: LucideIcon }[] = [
  { id: 'home',     label: 'Home',     icon: Home },
  { id: 'sessions', label: 'Sessions', icon: Clock },
]

const rightTabs: { id: NavTab; label: string; icon: LucideIcon }[] = [
  { id: 'fees', label: 'Fees', icon: DollarSign },
  { id: 'more', label: 'More', icon: MoreHorizontal },
]

export function BottomNav({ active, onChange, onFabClick }: BottomNavProps) {
  return (
    <nav className="fixed bottom-0 left-0 right-0 flex items-end border-t border-[var(--color-border)] bg-[var(--color-surface)] safe-area-pb">
      {leftTabs.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          className={cn(
            'flex flex-1 flex-col items-center gap-1 py-3 text-xs transition-colors',
            active === id
              ? 'text-[var(--color-accent)]'
              : 'text-[var(--color-text-muted)]'
          )}
        >
          <Icon size={20} />
          <span>{label}</span>
        </button>
      ))}

      {/* Center FAB */}
      <div className="flex flex-col items-center pb-2 px-4">
        <button
          onClick={onFabClick}
          className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#22C55E] hover:bg-[#16A34A] text-white shadow-xl transition-all active:scale-90 -translate-y-3"
        >
          <Plus size={26} />
        </button>
        <span className="text-[10px] text-[var(--color-text-muted)] -mt-1"> </span>
      </div>

      {rightTabs.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          onClick={() => onChange(id)}
          className={cn(
            'flex flex-1 flex-col items-center gap-1 py-3 text-xs transition-colors',
            active === id
              ? 'text-[var(--color-accent)]'
              : 'text-[var(--color-text-muted)]'
          )}
        >
          <Icon size={20} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}
