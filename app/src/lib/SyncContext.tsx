import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useAuth } from './auth'
import { syncNow } from './sync'
import { db } from './db'

export type SyncState = 'idle' | 'syncing' | 'success' | 'error'

interface SyncContextValue {
  state: SyncState
  error: string | null
  lastSyncAt: Date | null
  dirtyCount: number
  forceSync: () => Promise<void>
}

const SyncContext = createContext<SyncContextValue | null>(null)

export function SyncProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [state, setState] = useState<SyncState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [lastSyncAt, setLastSyncAt] = useState<Date | null>(null)
  const [dirtyCount, setDirtyCount] = useState(0)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  async function countDirty() {
    const tables = [db.sessions, db.venues, db.venueGroups, db.gameConfigs, db.financialTransactions]
    let total = 0
    for (const t of tables) {
      total += await t.filter((r: { _dirty?: boolean }) => !!r._dirty).count()
    }
    setDirtyCount(total)
  }

  async function runSync(userId: string) {
    setState('syncing')
    setError(null)
    try {
      await syncNow(userId)
      setLastSyncAt(new Date())
      setState('success')
      await countDirty()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
      setState('error')
    }
  }

  async function forceSync() {
    if (!user) return
    await runSync(user.id)
  }

  useEffect(() => {
    if (!user) return
    const userId = user.id

    // Initial sync on login
    runSync(userId)
    countDirty()

    // Reconnect sync
    const onOnline = () => runSync(userId)
    window.addEventListener('online', onOnline)

    // Sync when tab becomes visible (handles cross-device updates while tab was in background)
    const onVisible = () => { if (document.visibilityState === 'visible') runSync(userId) }
    document.addEventListener('visibilitychange', onVisible)

    // Periodic sync every 5 minutes
    intervalRef.current = setInterval(() => { runSync(userId) }, 5 * 60 * 1000)

    return () => {
      window.removeEventListener('online', onOnline)
      document.removeEventListener('visibilitychange', onVisible)
      if (intervalRef.current) clearInterval(intervalRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  return (
    <SyncContext.Provider value={{ state, error, lastSyncAt, dirtyCount, forceSync }}>
      {children}
    </SyncContext.Provider>
  )
}

export function useSyncStatus() {
  const ctx = useContext(SyncContext)
  if (!ctx) throw new Error('useSyncStatus must be used within SyncProvider')
  return ctx
}
