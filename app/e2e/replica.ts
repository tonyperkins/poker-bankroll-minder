import { type Page, expect } from '@playwright/test'

export const project = 'https://ledger.invalid'
const now = '2026-12-01T12:00:00.000Z'
export const userId = '00000000-0000-4000-8000-000000000001'
const user = { id: userId, email: 'player@example.com', aud: 'authenticated', app_metadata: {}, user_metadata: {} }
const session = {
  user, token_type: 'bearer', access_token: 'test-token', refresh_token: 'test-refresh',
  expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
}
const shared = { user_id: userId, updated_at: now, created_at: now, is_archived: false }
type Row = Record<string, unknown> & { id: string }

export async function mockReplica(page: Page) {
  const tables: Record<string, Row[]> = {
    venue_group: [],
    venue: [{ ...shared, id: 'venue', name: 'River', currency: 'USD' }],
    game_config: [{ ...shared, id: 'game', game_family: 'holdem', betting_structure: 'no_limit', stakes: [1, 2] }],
    session: [],
    financial_transaction: [],
  }
  const controls = {
    offline: false, rejectUpload: false, failOffset: -1, cap: 500, omitCount: false, omitSession: false,
    pauseUpload: async () => {}, pauseDownload: async () => {},
    uploads: [] as Row[], refreshes: 0,
  }
  await page.context().route('**/env-config.js', route => controls.offline ? route.abort() : route.fulfill({
    contentType: 'application/javascript',
    body: `window.__ENV__ = { VITE_SUPABASE_URL: "${project}", VITE_SUPABASE_ANON_KEY: "test" }`,
  }))
  await page.context().route(project + '/**', async route => {
    if (controls.offline) return route.abort()
    const request = route.request()
    const url = new URL(request.url())
    if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204 })
    if (url.pathname === '/auth/v1/token') {
      controls.refreshes++
      return route.fulfill({ json: session })
    }
    const table = url.pathname.split('/').pop()!
    if (!tables[table]) return route.abort()
    if (request.method() === 'POST') {
      const sent = request.postDataJSON() as Row[]
      controls.uploads.push(...sent)
      if (controls.rejectUpload && table === 'session') return route.fulfill({ status: 400, json: { message: 'rejected', code: '23514' } })
      if (table === 'session') await controls.pauseUpload()
      const winners = sent.map(row => {
        const current = tables[table].find(existing => existing.id === row.id)
        if (current && Date.parse(String(current.updated_at)) >= Date.parse(String(row.updated_at))) return current
        if (current) Object.assign(current, row)
        else tables[table].push(row)
        return row
      })
      return route.fulfill({ json: winners })
    }
    const offset = Number(url.searchParams.get('offset'))
    if (table === 'session') {
      if (offset === controls.failOffset) return route.fulfill({ status: 400, json: { message: 'failed page' } })
      await controls.pauseDownload()
    }
    const rows = table === 'session' && controls.omitSession ? [] : tables[table]
    const data = rows.slice(offset, offset + controls.cap)
    const range = data.length ? `${offset}-${offset + data.length - 1}/${rows.length}` : '*/0'
    return route.fulfill({ json: data, headers: controls.omitCount ? {} : {
      'content-range': range, 'access-control-expose-headers': 'content-range',
    } })
  })
  await page.addInitScript(value => {
    if (localStorage.getItem('fixture-loaded')) return
    localStorage.setItem('fixture-loaded', '1')
    localStorage.setItem('sb-ledger-auth-token', JSON.stringify(value))
  }, session)
  return { controls, tables }
}

export async function account(page: Page) {
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('button', { name: /Account/ }).click()
  await expect(page.getByText('Sync now')).toBeVisible()
}
