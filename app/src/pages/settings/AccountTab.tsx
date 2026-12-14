import { useAuth } from '@/lib/auth'
import { useSyncStatus } from '@/lib/SyncContext'
import { RefreshCw, CheckCircle, AlertCircle, Loader, WifiOff } from 'lucide-react'
import { cn } from '@/lib/utils'

function SyncStatusRow() {
  const { state, error, lastSyncAt, dirtyCount, forceSync } = useSyncStatus()

  const online = state !== 'offline'

  const icon = !online
    ? <WifiOff size={15} className="text-[var(--color-text-muted)]" />
    : state === 'syncing'
    ? <Loader size={15} className="animate-spin text-[var(--color-accent)]" />
    : state === 'success'
    ? <CheckCircle size={15} className="text-emerald-400" />
    : state === 'error'
    ? <AlertCircle size={15} className="text-red-400" />
    : <RefreshCw size={15} className="text-[var(--color-text-muted)]" />

  const label = !online
    ? 'Offline'
    : state === 'syncing'
    ? 'Syncing…'
    : state === 'success'
    ? lastSyncAt
      ? `Synced ${lastSyncAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
      : 'Synced'
    : state === 'error'
    ? 'Sync failed'
    : state === 'pending' ? 'Saved locally' : 'Not synced'

  return (
    <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="shrink-0">{icon}</span>
          <span className="text-sm text-[var(--color-text-primary)] truncate">{label}</span>
          {dirtyCount > 0 && (
            <span className="text-xs bg-orange-500/20 text-orange-400 rounded-full px-2 py-0.5 shrink-0">
              {dirtyCount} unsynced
            </span>
          )}
        </div>
        <button
          onClick={forceSync}
          disabled={state === 'syncing' || !online}
          className={cn(
            'flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg transition-colors shrink-0 whitespace-nowrap',
            state === 'syncing' || !online
              ? 'text-[var(--color-text-muted)] opacity-50 cursor-not-allowed'
              : 'text-[var(--color-accent)] hover:bg-[var(--color-accent)]/10'
          )}
        >
          <RefreshCw size={12} className={state === 'syncing' ? 'animate-spin' : ''} />
          Sync now
        </button>
      </div>

      {state !== 'success' && lastSyncAt && (
        <p className="text-xs text-[var(--color-text-muted)]">Last successful sync {lastSyncAt.toLocaleString()}</p>
      )}
      {state === 'error' && error && (
        <p className="text-xs text-red-400 bg-red-500/10 rounded-lg px-3 py-2 font-mono break-all">
          {error}
        </p>
      )}
    </div>
  )
}

export function AccountTab() {
  const { user, signOut } = useAuth()

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-raised)] p-4">
        <p className="text-xs text-[var(--color-text-muted)] mb-1">Signed in as</p>
        <p className="text-sm font-medium text-[var(--color-text-primary)]">{user?.email}</p>
      </div>

      <SyncStatusRow />

      <button onClick={signOut} className="btn-secondary w-full">
        Sign out
      </button>
    </div>
  )
}
