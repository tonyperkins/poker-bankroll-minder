import { useEffect, useState } from 'react'
import { useAuth } from '@/lib/auth'
import { pullFromSupabase, syncToSupabase } from '@/lib/sync'

export function useBootstrap() {
  const { user } = useAuth()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (!user) return
    
    // Initial sync bootstrap
    syncToSupabase()
      .then(() => pullFromSupabase(user.id))
      .finally(() => setReady(true))

    // Periodic sync check every 15 minutes when app remains active
    const interval = setInterval(() => {
      syncToSupabase().then(() => pullFromSupabase(user.id))
    }, 15 * 60 * 1000)

    return () => clearInterval(interval)
  }, [user?.id])

  return ready
}
