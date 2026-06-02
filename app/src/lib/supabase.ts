import { createClient } from '@supabase/supabase-js'

// Runtime config from env-config.js (injected by container entrypoint) takes
// precedence over build-time env vars. This allows Dockhand to manage credentials.
function getSupabaseClient() {
  const runtimeConfig = (typeof window !== 'undefined' && (window as any).__ENV__) || {}
  const url = (runtimeConfig.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL) as string
  const key = (runtimeConfig.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string
  if (!url || !key) {
    throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment')
  }
  return createClient(url, key)
}

export const supabase = getSupabaseClient()
