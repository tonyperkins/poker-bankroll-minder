import { createContext, useContext, useCallback, useEffect, useState, type ReactNode } from 'react'
import { useAuth } from './auth'
import { countDirty, onScheduledSync, syncNow, type SyncResult } from './sync'
import { useLiveQuery } from 'dexie-react-hooks'

export type SyncState = 'idle' | 'syncing' | SyncResult['state']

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
  const userId = user?.id
  const dirtyCount = useLiveQuery(() => userId ? countDirty(userId) : 0, [userId], 0)

  const forceSync = useCallback(async () => {
    if (!userId) return
    setState('syncing')
    setError(null)
    const result = await syncNow(userId)
    if (result.state === 'success') setLastSyncAt(new Date())
    if (result.state === 'error') setError(result.message)
    setState(navigator.onLine ? result.state : 'offline')
  }, [userId])

  useEffect(() => {
    if (!userId) return
    const unsubscribe = onScheduledSync(forceSync)
    const offline = () => setState('offline')
    const visible = () => { if (document.visibilityState === 'visible') void forceSync() }
    const interval = setInterval(forceSync, 5 * 60 * 1000)
    window.addEventListener('online', forceSync)
    window.addEventListener('offline', offline)
    document.addEventListener('visibilitychange', visible)
    void forceSync()
    return () => {
      unsubscribe()
      clearInterval(interval)
      window.removeEventListener('online', forceSync)
      window.removeEventListener('offline', offline)
      document.removeEventListener('visibilitychange', visible)
    }
  }, [userId, forceSync])

  const displayState = state === 'success' && dirtyCount ? 'pending' : state
  return (
    <SyncContext.Provider value={{ state: displayState, error, lastSyncAt, dirtyCount, forceSync }}>
      {children}
    </SyncContext.Provider>
  )
}

export function useSyncStatus() {
  const ctx = useContext(SyncContext)
  if (!ctx) throw new Error('useSyncStatus must be used within SyncProvider')
  return ctx
}
