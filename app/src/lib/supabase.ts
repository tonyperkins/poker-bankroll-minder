import { createClient, type Session } from '@supabase/supabase-js'

const configKey = 'pbm.public-config.v1'

function publicConfig(url: unknown, key: unknown) {
  if (typeof url !== 'string' || typeof key !== 'string' || !key.trim()) return null
  try {
    const parsed = new URL(url)
    if (parsed.username || parsed.password || parsed.search || parsed.hash) return null
    if (parsed.protocol !== 'https:' &&
        !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) return null
    return { url: parsed.href, key }
  } catch {
    return null
  }
}

function readConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(configKey) ?? 'null')
    return publicConfig(saved?.url, saved?.key)
  } catch {
    return null
  }
}

const cached = readConfig()

function storageKey(url: string) {
  return `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
}

export function storedSession(): Session | null {
  if (!cached) return null
  try {
    const session = JSON.parse(localStorage.getItem(storageKey(cached.url)) ?? 'null')
    if (session?.user?.id && session.access_token && session.refresh_token && session.expires_at) return session
  } catch {
    return null
  }
  return null
}

async function loadClient() {
  await new Promise<void>(resolve => {
    const script = document.createElement('script')
    script.src = '/env-config.js'
    script.onload = script.onerror = () => resolve()
    document.head.appendChild(script)
  })
  const runtime = window.__ENV__
  const fresh = publicConfig(runtime?.VITE_SUPABASE_URL, runtime?.VITE_SUPABASE_ANON_KEY)
    ?? publicConfig(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
  if (fresh && cached && fresh.url !== cached.url) return null
  const config = fresh ?? cached
  if (!config) return null
  const client = createClient(config.url, config.key, { auth: { storageKey: storageKey(config.url) } })
  if (fresh) {
    try { localStorage.setItem(configKey, JSON.stringify(fresh)) } catch { /* optional cache */ }
  }
  return client
}

export const clientReady = loadClient().catch(() => null)
