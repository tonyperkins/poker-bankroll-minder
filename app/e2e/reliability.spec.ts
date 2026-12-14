import { test, expect, type Page } from '@playwright/test'

test.use({ timezoneId: 'America/Chicago' })

async function localSession(page: Page) {
  await page.route('**/env-config.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: 'window.__ENV__ = { VITE_SUPABASE_URL: "https://ledger.invalid", VITE_SUPABASE_ANON_KEY: "test" }',
  }))
  await page.goto('/?test=true')
  await page.getByRole('button', { name: 'Sessions' }).click()
  await page.evaluate(async () => {
    const database = window.db!
    const shared = { userId: 'test-user-id', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), isArchived: false }
    await database.venues.add({ ...shared, id: 'venue', name: 'River', currency: 'USD' })
    await database.gameConfigs.add({ ...shared, id: 'game', gameFamily: 'holdem', bettingStructure: 'no_limit', stakes: [1, 2] })
    const sessions = await import('/src/hooks/useSessions.ts')
    await sessions.logCompletedCashSession({
      userId: shared.userId, venueId: 'venue', gameConfigId: 'game',
      buyIn: 20000, cashOut: 25000, startedAt: '2026-12-13T02:00:00Z', endedAt: '2026-12-13T04:00:00Z',
    })
  })
}

test('cancel discards a rebuy and save commits the preview', async ({ page }) => {
  await localSession(page)
  const addRebuy = async () => {
    await page.getByText('River', { exact: true }).click()
    await page.getByText('+ Add', { exact: true }).first().click()
    await page.getByPlaceholder('Amount', { exact: true }).fill('100')
    await page.getByRole('button', { name: 'Add', exact: true }).click()
    await expect(page.getByText('-$50', { exact: true })).toHaveCount(1)
    await expect(page.getByText('+$50', { exact: true }).first()).toBeVisible()
  }
  await addRebuy()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Sessions' }).click()
  await addRebuy()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('-$25/hr', { exact: true })).toBeVisible()
  await expect(page.getByText('+$50', { exact: true })).toHaveCount(0)
})

test('reversed times and stale drafts cannot overwrite newer history', async ({ page }) => {
  await localSession(page)
  await page.getByText('River', { exact: true }).click()
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.locator('input[type=datetime-local]').last().fill('2026-12-12T19:00')
  await page.getByText('Apply Times').click()
  await expect(page.getByRole('alert')).toContainText('before start')
  await page.locator('input[type=datetime-local]').last().fill('2026-12-12T23:00')
  await page.getByText('Apply Times').click()
  await page.evaluate(async () => {
    const database = window.db!
    const session = await database.sessions.toCollection().first()
    await database.sessions.update(session!.id, { notes: 'new version', updatedAt: '2027-01-01T12:00:00Z' })
  })
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('session changed')
  expect(await page.evaluate(() => window.db!.sessions.toCollection().first())).toMatchObject({
    notes: 'new version', endedAt: '2026-12-13T04:00:00Z',
  })
})

test('fees keep exact cents and reject stale edits and deletes', async ({ page }) => {
  await localSession(page)
  const result = await page.evaluate(async () => {
    const { parseCents } = await import('/src/lib/money.ts')
    const { saveTransaction, softDeleteTransaction } = await import('/src/hooks/useTransactions.ts')
    const fees = window.db!.financialTransactions
    await saveTransaction({
      id: 'fee', userId: 'test-user-id', type: 'membership', amount: parseCents('12.34'),
      occurredAt: '2026-12-12T19:00:00Z',
    })
    const original = (await fees.get('fee'))!
    await saveTransaction({ ...original, amount: parseCents('14.79') }, original.updatedAt)
    const attempts = await Promise.allSettled([
      saveTransaction(original, original.updatedAt), softDeleteTransaction(original),
    ])
    const latest = (await fees.get('fee'))!
    await softDeleteTransaction(latest)
    return {
      original: original.amount, invalid: parseCents('12.345'), latest: latest.amount,
      statuses: attempts.map(attempt => attempt.status), deleted: (await fees.get('fee'))!.deletedAt,
    }
  })
  expect(result).toEqual({
    original: 1234, invalid: null, latest: 1479, statuses: ['rejected', 'rejected'], deleted: expect.any(String),
  })
})

test('simultaneous starts, tips and tournament corrections preserve financial invariants', async ({ page }) => {
  await localSession(page)
  const result = await page.evaluate(async () => {
    const sessions = await import('/src/hooks/useSessions.ts')
    const attempts = await Promise.allSettled([1, 2].map(() =>
      sessions.startTournamentSession('test-user-id', 'venue', 'game', 5000)))
    const current = await window.db!.sessions.where('kind').equals('tournament').first()
    const id = current!.id
    await Promise.all([100, 200].map(amount => sessions.addExpense(id, { type: 'tips', amount })))
    await sessions.addEntry(id, 'addon', 2500)
    await sessions.closeTournament(id, 0)
    const [invalid] = await Promise.allSettled([sessions.removeEntry(id, 0)])
    return { winners: attempts.filter(attempt => attempt.status === 'fulfilled').length, invalid: invalid.status }
  })
  expect(result).toEqual({ winners: 1, invalid: 'rejected' })
  await page.getByText('Entries', { exact: true }).click()
  await page.getByText('addon $25').click()
  await page.getByRole('button', { name: 'Remove investment' }).click()
  await page.getByRole('button', { name: /^tips /i }).first().click()
  await page.getByRole('button', { name: 'Remove expense' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Edit Session')).toHaveCount(0)
  const session = await page.evaluate(() => window.db!.sessions.where('kind').equals('tournament').first())
  expect(session).toMatchObject({ entries: [{ type: 'initial', amount: 5000 }], payout: { amount: 0 }, _dirty: true })
  expect(session!.expenses).toHaveLength(1)
})

test('exports and pending counts exclude a second local profile', async ({ page }) => {
  await localSession(page)
  const result = await page.evaluate(async () => {
    const database = window.db!
    const session = await database.sessions.toCollection().first()
    await database.sessions.add({ ...session!, id: 'other', userId: 'other', notes: 'private' })
    await database.venues.add({ ...(await database.venues.get('venue'))!, id: 'other', userId: 'other', name: 'private' })
    const { exportSessionsJSON, exportSessionsCSV } = await import('/src/lib/csvUtility.ts')
    const { countDirty } = await import('/src/lib/sync.ts')
    return {
      json: await exportSessionsJSON('test-user-id'),
      csv: await exportSessionsCSV('test-user-id'),
      count: await countDirty('test-user-id'),
    }
  })
  expect(result.count).toBe(1)
  for (const content of [result.json, result.csv]) {
    expect(content).not.toContain('private')
    expect(content).toContain('River')
  }
})

test('calendar filters use the local start day across evening and DST boundaries', async ({ page }) => {
  await localSession(page)
  const result = await page.evaluate(async () => {
    const { filterSessions } = await import('/src/lib/filterSessions.ts')
    const { computePresetDates } = await import('/src/lib/calendar.ts')
    const days = ['2026-12-12', '2026-03-08', '2026-11-01']
    const matches = days.map(day => {
      const midnight = new Date(day + 'T00:00:00')
      const next = new Date(midnight)
      next.setDate(next.getDate() + 1)
      const starts = [midnight.getTime() - 1, midnight.getTime(), next.getTime() - 1, next.getTime()]
      const sessions = starts.map((time, id) => ({ id, startedAt: new Date(time).toISOString(), endedAt: 'closed' }))
      return filterSessions(sessions, { datePreset: 'custom', startDate: day, endDate: day }, []).map((row: { id: number }) => row.id)
    })
    const evening = new Date('2027-01-01T02:00:00Z')
    return { matches, week: computePresetDates('7d', evening), month: computePresetDates('this_month', evening) }
  })
  expect(result).toEqual({
    matches: [[1, 2], [1, 2], [1, 2]],
    week: { startDate: '2026-12-25', endDate: '2026-12-31' },
    month: { startDate: '2026-12-01', endDate: '2026-12-31' },
  })
})
