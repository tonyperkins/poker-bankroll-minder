import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { clientReady, storedSession } from './supabase'

interface AuthContextValue {
  user: User | null
  session: Session | null
  loading: boolean
  signInWithEmail: (email: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)


export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState(storedSession)
  const [loading, setLoading] = useState(!session)
  const [configError, setConfigError] = useState(false)

  useEffect(() => {
    // Test mode: bypass auth for E2E screenshot testing (check URL param).
    // Gated to dev builds so this branch is tree-shaken out of production.
    const urlParams = new URLSearchParams(window.location.search);
    if (import.meta.env.DEV && urlParams.get('test') === 'true') {
      const now = new Date().toISOString()
      const testSession: Session = {
        user: {
          id: 'test-user-id',
          email: 'test@example.com',
          aud: 'authenticated',
          role: 'authenticated',
          app_metadata: {},
          user_metadata: {},
          created_at: now,
        },
        access_token: 'test-token',
        refresh_token: 'test-refresh',
        expires_in: 3600,
        token_type: 'bearer',
      }
      setSession(testSession)
      setLoading(false)
      return
    }

    let cancelled = false
    let unsubscribe: (() => void) | undefined
    clientReady.then(client => {
      if (cancelled) return
      if (!client) {
        setConfigError(true)
        return
      }
      const { data } = client.auth.onAuthStateChange((event, current) => {
        setSession(event === 'INITIAL_SESSION' && !current ? storedSession() : current)
        setLoading(false)
      })
      unsubscribe = () => data.subscription.unsubscribe()
    })
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [])

  async function signInWithEmail(email: string): Promise<{ error: string | null }> {
    const client = await clientReady
    if (!client) return { error: 'Reconnect and retry.' }
    const { error } = await client.auth.signInWithOtp({
      email,
      options: { 
        shouldCreateUser: true,
        emailRedirectTo: window.location.origin
      },
    })
    return { error: error?.message ?? null }
  }

  async function signOut() {
    const client = await clientReady
    await client?.auth.signOut()
  }

  if (configError) {
    return (
      <main className="mx-auto max-w-sm space-y-4 p-6">
        <h1 className="text-lg font-bold">Bankroll Minder</h1>
        <p>Connection settings are missing or the project changed. Your local data has not been cleared.</p>
        <p>Reconnect and retry. If this continues, check the deployment settings.</p>
        <button className="btn-primary" onClick={() => window.location.reload()}>Retry</button>
      </main>
    )
  }

  return (
    <AuthContext.Provider
      value={{ user: session?.user ?? null, session, loading, signInWithEmail, signOut }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
