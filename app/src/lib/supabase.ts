import { createClient } from '@supabase/supabase-js'

// Runtime config from env-config.js (injected by container entrypoint) takes
// precedence over build-time env vars. This allows Dockhand to manage credentials.
const runtimeConfig = (typeof window !== 'undefined' && (window as any).__ENV__) || {}

const supabaseUrl = (runtimeConfig.VITE_SUPABASE_URL || import.meta.env.VITE_SUPABASE_URL) as string
const supabaseAnonKey = (runtimeConfig.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY) as string

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in environment')
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
