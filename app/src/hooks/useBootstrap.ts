import { useEffect, useState } from 'react'
import { useAuth } from '@/lib/auth'
import { syncNow } from '@/lib/sync'

export function useBootstrap() {
  const { user } = useAuth()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!user) return
    const userId = user.id

    // Initial reconciliation: push any local changes, then pull remote winners.
    syncNow(userId).finally(() => setReady(true))

    // Reconcile again whenever connectivity returns.
    const onOnline = () => { syncNow(userId).catch(err => console.error('[sync] online sync failed:', err)) }
    window.addEventListener('online', onOnline)

    // Periodic reconciliation while the app stays open.
    const interval = setInterval(() => {
      syncNow(userId).catch(err => console.error('[sync] periodic sync failed:', err))
    }, 5 * 60 * 1000)

    return () => {
      window.removeEventListener('online', onOnline)
      clearInterval(interval)
    }
    // Re-run only when the authenticated user changes; `user.id` captures that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id])

  return ready
}
