import { test, expect } from '@playwright/test'
import { mockReplica, account, userId } from './replica'

const remote = {
  user_id: userId, kind: 'cash', venue_id: 'venue', game_config_id: 'game',
  started_at: '2026-12-01T10:00:00Z', ended_at: '2026-12-01T12:00:00Z',
  updated_at: '2026-12-01T12:00:00Z', created_at: '2026-12-01T10:00:00Z',
  cash_out: 25000, buy_ins: [{ id: 'buy', amount: 20000 }], expenses: [],
}

test('failed or uncounted pages retain local history until a complete retry', async ({ page }) => {
  const { controls, tables } = await mockReplica(page)
  controls.cap = 1
  controls.failOffset = 0
  tables.session = [{ ...remote, id: 'first' }, { ...remote, id: 'last' }]
  await page.goto('/')
  await account(page)
  await expect(page.getByText('Sync failed')).toBeVisible()
  await expect(page.getByText(/Last successful sync/)).toHaveCount(0)
  controls.failOffset = -1
  const sync = () => page.getByText('Sync now').click()
  const ids = () => page.evaluate(() => window.db!.sessions.toCollection().primaryKeys())
  await sync()
  await expect.poll(ids).toEqual(['first', 'last'])
  await expect(page.getByText(/^Synced/)).toBeVisible()
  tables.session[1] = { ...remote, id: 'replacement' }
  controls.failOffset = 1
  await sync()
  await expect(page.getByText('Sync failed')).toBeVisible()
  expect(await ids()).toEqual(['first', 'last'])
  controls.failOffset = -1
  controls.omitCount = true
  await sync()
  await expect(page.getByText(/Incomplete venue_group/)).toBeVisible()
  expect(await ids()).toEqual(['first', 'last'])
  controls.omitCount = false
  await sync()
  await expect.poll(ids).toEqual(['first', 'replacement'])
})

test('a rejected upload stays pending and a delayed acknowledgement preserves the next edit', async ({ page, isMobile }) => {
  const { controls, tables } = await mockReplica(page)
  tables.session = [{ ...remote, id: 'cash' }]
  await page.goto('/')
  await account(page)
  await expect(page.getByText(/^Synced/)).toBeVisible()
  const tip = (amount: number) => page.evaluate(async value => {
    const { addExpense } = await import('/src/hooks/useSessions.ts')
    await addExpense('cash', { amount: value, type: 'tips' })
  }, amount)
  const sync = () => page.getByText('Sync now').click()
  controls.rejectUpload = true
  await tip(100)
  await sync()
  const failure = page.getByText('Sync failed', { exact: true })
  await expect(failure).toBeVisible()
  await expect(page.getByText(/unsynced/)).toBeVisible()
  if (isMobile) await page.setViewportSize({ width: 320, height: 700 })
  await expect(failure).toBeInViewport({ ratio: 1 })
  expect(await failure.evaluate(label => label.scrollWidth <= label.clientWidth)).toBe(true)
  controls.rejectUpload = false
  let release!: () => void
  const hold = new Promise<void>(resolve => { release = resolve })
  let waiting = false
  controls.pauseUpload = async () => { waiting = true; await hold }
  await sync()
  await expect.poll(() => waiting).toBe(true)
  await tip(200)
  await page.evaluate(async () => (await import('/src/lib/sync.ts')).scheduleSync(0))
  release()
  await expect.poll(() => tables.session[0].expenses).toHaveLength(2)
  await expect(page.getByText(/^Synced/)).toBeVisible()
  await expect(page.getByText(/unsynced/)).toHaveCount(0)
  expect(tables.session).toHaveLength(1)
  expect(await page.evaluate(() => window.db!.sessions.get('cash'))).toMatchObject({
    _dirty: false, expenses: [{ amount: 100 }, { amount: 200 }],
  })
})

test('a concurrent edit survives orphan cleanup and a newer remote delete wins', async ({ page }) => {
  const { controls, tables } = await mockReplica(page)
  tables.session = [{ ...remote, id: 'cash' }]
  await page.goto('/')
  await account(page)
  await expect(page.getByText(/^Synced/)).toBeVisible()
  tables.session = []
  let release!: () => void
  let waiting = false
  const hold = new Promise<void>(resolve => { release = resolve })
  controls.pauseDownload = async () => { waiting = true; await hold }
  await page.getByText('Sync now').click()
  await expect.poll(() => waiting).toBe(true)
  await page.evaluate(() => window.db!.sessions.update('cash', { _dirty: true, notes: 'offline', updatedAt: '2026-12-02T12:00:00Z' }))
  release()
  await expect(page.getByText('Saved locally')).toBeVisible()
  expect(await page.evaluate(() => window.db!.sessions.get('cash'))).toMatchObject({ _dirty: true, notes: 'offline' })
  const deleted = '2026-12-03T12:00:00Z'
  tables.session = [{ ...remote, id: 'cash', updated_at: deleted, deleted_at: deleted }]
  await page.getByText('Sync now').click()
  await expect(page.getByText(/^Synced/)).toBeVisible()
  expect(await page.evaluate(() => window.db!.sessions.get('cash'))).toMatchObject({ _dirty: false, deletedAt: deleted })
})

test('a session omitted immediately after acknowledgement is retained for retry', async ({ page }) => {
  const { controls, tables } = await mockReplica(page)
  tables.session = [{ ...remote, id: 'cash' }]
  await page.goto('/')
  await account(page)
  await expect(page.getByText(/^Synced/)).toBeVisible()
  await page.evaluate(() => window.db!.sessions.update('cash', {
    _dirty: true, updatedAt: '2026-12-02T12:00:00Z', notes: 'keep',
  }))
  controls.omitSession = true
  await page.getByText('Sync now').click()
  await expect(page.getByText('Sync failed')).toBeVisible()
  expect(await page.evaluate(() => window.db!.sessions.get('cash'))).toMatchObject({ _dirty: true, notes: 'keep' })
  controls.omitSession = false
  await page.getByText('Sync now').click()
  await expect(page.getByText(/^Synced/)).toBeVisible()
  expect(tables.session).toHaveLength(1)
})
