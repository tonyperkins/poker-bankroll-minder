import type { BankrollDatabase } from '@/lib/db'

declare global {
  interface Window {
    /** Runtime Supabase config injected by docker-entrypoint.sh */
    __ENV__?: {
      VITE_SUPABASE_URL?: string
      VITE_SUPABASE_ANON_KEY?: string
    }
    /** Dexie handle exposed in dev for Playwright E2E data setup */
    db?: BankrollDatabase
  }
}

export {}
