import { test, expect } from '@playwright/test'
import { account, mockReplica } from './replica'

test('an expired session can record play across offline restarts and sync once on reconnect', async ({ page, context }) => {
  const { controls, tables } = await mockReplica(page)
  await page.goto('/')
  await account(page)
  await expect(page.getByText(/^Synced/)).toBeVisible()
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    const key = 'sb-ledger-auth-token'
    const session = JSON.parse(localStorage.getItem(key)!)
    localStorage.setItem(key, JSON.stringify({ ...session, expires_at: 1 }))
  })
  controls.offline = true
  await context.setOffline(true)
  await page.close()
  const offline = await context.newPage()
  await offline.goto('/')
  await offline.getByRole('button', { name: 'Sessions' }).click()
  await offline.locator('nav button').nth(2).click()
  await offline.getByText('Active', { exact: true }).locator('+ button').click()
  await offline.getByPlaceholder('200').fill('200.25')
  await offline.getByText('Start Session', { exact: true }).click()
  await offline.getByRole('button', { name: '$2', exact: true }).click()
  await expect(offline.getByText('1× · $2')).toBeVisible()
  await offline.getByRole('button', { name: 'Close', exact: true }).click()
  await offline.getByPlaceholder('0', { exact: true }).fill('250.25')
  await offline.getByRole('button', { name: 'Close Session' }).click()
  await expect(offline.getByText('River', { exact: true })).toBeVisible()
  await expect(offline.getByText('+$50', { exact: true }).first()).toBeVisible()
  await offline.close()
  const reopened = await context.newPage()
  await reopened.goto('/')
  await reopened.getByRole('button', { name: 'Sessions' }).click()
  await expect(reopened.getByText('River', { exact: true })).toBeVisible()
  await expect(reopened.getByRole('status')).toContainText('1 pending')
  await account(reopened)
  await expect(reopened.getByText('Offline', { exact: true })).toBeVisible()
  expect(controls.uploads).toHaveLength(0)
  controls.offline = false
  await context.setOffline(false)
  await expect(reopened.getByText(/^Synced/)).toBeVisible({ timeout: 20000 })
  expect(controls.refreshes).toBeGreaterThan(0)
  expect(tables.session).toHaveLength(1)
  expect(tables.session[0]).toMatchObject({
    buy_ins: [{ amount: 20025 }], cash_out: 25025, expenses: [{ type: 'tips', amount: 200 }],
  })
  expect(controls.uploads.filter(row => row.kind === 'cash')).toHaveLength(1)
})

test('a changed project blocks sync and retains local storage', async ({ page, context }) => {
  const { controls } = await mockReplica(page)
  await page.goto('/')
  await account(page)
  await expect(page.getByText(/^Synced/)).toBeVisible()
  await context.route('**/env-config.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.__ENV__ = { VITE_SUPABASE_URL: "https://other.invalid", VITE_SUPABASE_ANON_KEY: "test" }',
  }))
  await page.reload()
  await expect(page.getByText(/project changed/)).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('pbm.public-config.v1'))).toContain('ledger.invalid')
  expect(controls.uploads).toHaveLength(0)
})

test('first use without a project shows recovery instructions, even with a test query', async ({ page }) => {
  await page.route('**/env-config.js', route => route.abort())
  await page.goto('/?test=true')
  await expect(page.getByText(/Connection settings are missing/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sessions' })).toHaveCount(0)
})

test('sign-out prevents reopening a previously cached account offline', async ({ page, context }) => {
  const { controls } = await mockReplica(page)
  await page.goto('/')
  await account(page)
  await expect(page.getByText(/^Synced/)).toBeVisible()
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByText('Send magic link')).toBeVisible()
  controls.offline = true
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByText('Send magic link')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sessions' })).toHaveCount(0)
})
