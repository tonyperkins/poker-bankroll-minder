import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { account, mockReplica, userId } from './replica'

const stamp = '2026-03-01T01:00:00.000Z'
const later = '2026-03-01T04:00:00.000Z'
const owner = 'test-user-id'
const id = (index: number) => `11111111-0000-4000-8000-${String(index).padStart(12, '0')}`
const common = { userId: owner, createdAt: stamp, updatedAt: later }
const session = {
  ...common, venueId: id(2), gameConfigId: id(3), startedAt: stamp, endedAt: later,
  expenses: [{ id: 'tip', amount: 125, type: 'tips', notes: 'tip' }],
}
const ledger = {
  venueGroups: [{ ...common, id: id(1), name: 'Club', isArchived: true }],
  venues: [{ ...common, id: id(2), name: 'River', currency: 'USD', isArchived: true, venueGroupId: id(1), currentHourlyRate: 1200 }],
  gameConfigs: [{ ...common, id: id(3), gameFamily: 'holdem', bettingStructure: 'no_limit', stakes: [0.5, 1], isArchived: true }],
  financialTransactions: [
    { ...common, id: id(4), type: 'time_purchase', venueId: id(2), amount: 1375, occurredAt: stamp },
    { ...common, id: id(5), type: 'membership', venueGroupId: id(1), amount: 2001, occurredAt: stamp, periodStart: stamp, periodEnd: later, _dirty: true },
    { ...common, id: id(6), type: 'membership', amount: 7000, occurredAt: stamp, deletedAt: later },
  ],
  sessions: [
    { ...session, id: id(7), kind: 'cash', buyIns: [{ id: 'buy', amount: 10101, occurredAt: stamp }, { id: 'rebuy', amount: 5033, occurredAt: stamp }], cashOut: 25134, _dirty: true },
    { ...session, id: id(8), kind: 'tournament', tournamentName: 'Weekend', notes: 'bubble', entries: [
      { id: 'seat', type: 'initial', amount: 4500 }, { id: 'extra', type: 'addon', amount: 555 },
    ], payout: { amount: 0, place: 4 } },
  ],
}

async function openFiles(page: Page) {
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('button', { name: /Import \/ Export/ }).click()
}

async function setup(page: Page) {
  await page.route('**/env-config.js', route => route.abort())
  await page.goto('/?test=true')
  await openFiles(page)
}

async function download(page: Page) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download backup' }).click()
  const file = await pending
  expect(file.suggestedFilename()).toMatch(/^pbm-ledger-.*\.json$/)
  return readFile(await file.path(), 'utf8')
}

async function select(page: Page, contents: string) {
  const picker = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Preview restore' }).click()
  await (await picker).setFiles({ name: 'ledger.json', mimeType: 'application/json', buffer: Buffer.from(contents) })
}

async function seed(page: Page) {
  await page.evaluate(async rows => {
    for (const [name, records] of Object.entries(rows)) await window.db!.table(name).bulkAdd(records)
  }, ledger)
}

async function snapshot(page: Page) {
  return page.evaluate(async () => {
    const { createBackup } = await import('/src/lib/backup.ts')
    return JSON.parse((await createBackup('test-user-id')).json).tables
  })
}

test('device backup includes pending changes and round-trips every record exactly once', async ({ page }) => {
  await setup(page)
  await seed(page)
  await page.evaluate(() => window.db!.venues.add({
    id: 'foreign', userId: 'someone-else', name: 'Private', currency: 'USD', isArchived: false,
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  }))
  const json = await download(page)
  expect(json).not.toContain('Private')
  expect(JSON.parse(json).tables).toEqual(ledger)
  await page.evaluate(async () => {
    for (const table of window.db!.tables) await table.where('userId').equals('test-user-id').delete()
  })
  await select(page, json)
  await expect(page.getByText(/2 pending at backup/)).toBeVisible()
  await expect(page.getByText('$49.45', { exact: true })).toBeVisible()
  await expect(page.getByText('$33.76', { exact: true })).toBeVisible()
  const confirm = page.getByRole('button', { name: 'Restore 8 records' })
  await expect(confirm).toBeDisabled()
  await page.getByRole('button', { name: 'Cancel' }).click()
  expect(await page.evaluate(() => window.db!.sessions.count())).toBe(0)
  await select(page, json)
  await page.getByRole('checkbox').check()
  await confirm.click()
  await expect(page.getByText(/Restored 8 locally/)).toBeVisible()
  await page.reload()
  await openFiles(page)
  const restored = await snapshot(page)
  for (const [name, rows] of Object.entries(ledger)) {
    expect(restored[name]).toEqual(rows.map(row => ({ ...row, _dirty: true })))
  }
  await select(page, json)
  await expect(page.getByText(/Nothing to restore/)).toBeVisible()
  expect(await snapshot(page)).toEqual(restored)
  expect(await page.evaluate(() => window.db!.venues.get('foreign'))).toMatchObject({ name: 'Private' })
})

test('merge preserves pending, newer and deleted records and never removes local-only rows', async ({ page }) => {
  await setup(page)
  await seed(page)
  const json = await download(page)
  await page.evaluate(async ids => {
    const database = window.db!
    await database.sessions.update(ids.cash, { _dirty: true, notes: 'pending', updatedAt: '2026-03-01T02:00:00Z' })
    await database.sessions.update(ids.tournament, { notes: 'newer', updatedAt: '2026-04-01T02:00:00Z' })
    await database.financialTransactions.update(ids.fee, { deletedAt: '2026-03-01T02:00:00Z', updatedAt: '2026-03-01T02:00:00Z' })
    await database.venues.update(ids.venue, { name: 'Older', updatedAt: '2026-03-01T02:00:00Z' })
    await database.venueGroups.add({ ...ids.group, name: 'Extra', id: ids.extra })
  }, { cash: id(7), tournament: id(8), venue: id(2), fee: id(4), group: ledger.venueGroups[0], extra: id(10) })
  await select(page, json)
  await expect(page.getByText(/2 pending · 2 deleted · 1 newer · 2 same timestamp/)).toBeVisible()
  await page.getByRole('button', { name: 'Restore 1 record', exact: true }).click()
  await expect(page.getByText(/Restored 1 locally/)).toBeVisible()
  const rows = await snapshot(page)
  expect(rows.sessions.map((row: { notes: string }) => row.notes)).toEqual(['pending', 'newer'])
  expect(rows.venues[0]).toEqual({ ...ledger.venues[0], _dirty: true })
  expect(rows.financialTransactions[0].deletedAt).toBeTruthy()
  expect(rows.venueGroups[1].name).toBe('Extra')
})

test('a changed ledger invalidates the preview and a late ID collision rolls back every store', async ({ page }) => {
  await setup(page)
  await seed(page)
  const json = await download(page)
  await page.evaluate(async () => {
    for (const table of window.db!.tables) await table.clear()
  })
  await select(page, json)
  await page.getByRole('checkbox').check()
  await page.evaluate(group => window.db!.venueGroups.add(group), ledger.venueGroups[0])
  await page.getByRole('button', { name: 'Restore 8 records' }).click()
  await expect(page.getByRole('alert')).toContainText('changed after preview')
  await page.evaluate(() => window.db!.venueGroups.clear())
  await select(page, json)
  await page.getByRole('checkbox').check()
  await page.evaluate(row => window.db!.table('sessions').add({ ...row, userId: 'someone-else' }), ledger.sessions[1])
  await page.getByRole('button', { name: 'Restore 8 records' }).click()
  await expect(page.getByRole('alert')).toContainText('Nothing was restored')
  for (const records of Object.values(await snapshot(page))) expect(records).toEqual([])
  await select(page, json)
  await expect(page.getByRole('alert')).toContainText('another account')
})

const remote = { user_id: userId, created_at: stamp, updated_at: later, deleted_at: null }
const daily = {
  version: 1, exportedAt: later,
  tables: {
    venue_group: [{ ...remote, id: id(1), name: 'Group', is_archived: false, notes: null }],
    venue: [{ ...remote, id: id(2), name: 'River', venue_group_id: id(1), currency: 'USD', current_hourly_rate: null,
      notes: null, address: null, phone: null, is_archived: false }],
    game_config: [{ ...remote, id: id(3), name: null, game_family: 'holdem', betting_structure: 'no_limit', stakes: [1, 2], is_archived: false }],
    financial_transaction: [{ ...remote, id: id(4), type: 'membership', amount: 2001, occurred_at: stamp, venue_id: null,
      venue_group_id: id(1), notes: null, period_start: stamp, period_end: later }],
    session: [{ ...remote, id: id(7), kind: 'cash', venue_id: id(2), game_config_id: id(3), started_at: stamp, ended_at: later,
      buy_ins: ledger.sessions[0].buyIns, expenses: session.expenses, cash_out: 25134, notes: null,
      tournament_name: null, entries: null, payout: null }],
  },
}

test('daily snapshot restores offline and uploads once on reconnect', async ({ page, context }) => {
  const { tables, controls } = await mockReplica(page)
  tables.venue = []
  tables.game_config = []
  await page.goto('/')
  await account(page)
  await expect(page.getByText(/^Synced/)).toBeVisible()
  controls.offline = true
  await context.setOffline(true)
  await page.getByRole('button').first().click()
  await page.getByRole('button', { name: /Import \/ Export/ }).click()
  await select(page, JSON.stringify(daily))
  await expect(page.getByText(/Daily snapshot/)).toBeVisible()
  await page.getByRole('button', { name: 'Restore 5 records' }).click()
  await expect(page.getByText(/Restored 5 locally/)).toBeVisible()
  expect(controls.uploads).toHaveLength(0)
  controls.offline = false
  await context.setOffline(false)
  await expect.poll(() => tables.session).toHaveLength(1)
  expect(tables).toEqual(daily.tables)
  expect(controls.uploads).toHaveLength(5)
})

test('malformed, incomplete, wrong-account and incompatible files cannot write records', async ({ page }) => {
  await setup(page)
  const file = JSON.parse(await download(page))
  const altered = { ...file, tables: ledger }
  const wrongUser = { ...file, userId: 'other' }
  const raw = JSON.stringify(daily).replaceAll(userId, owner)
  const duplicate = JSON.parse(raw)
  duplicate.tables.session.push(duplicate.tables.session[0])
  for (const [contents, message] of [
    ['{', 'valid JSON'],
    [JSON.stringify({ version: 1, sessions: [] }), 'Session exports'],
    [JSON.stringify({ ...file, version: 99 }), 'other file versions'],
    [JSON.stringify(altered), 'checksum'],
    [JSON.stringify(wrongUser), 'Sign in'],
    [JSON.stringify(duplicate), 'Duplicate record ID'],
    [raw.replace(owner, 'other'), 'another account'],
    [raw.replace('2001', '20.01'), 'Invalid ledger'],
    [raw.replace('10101', '-100'), 'Invalid ledger'],
    [raw.replace('"venue_id":"' + id(2), '"venue_id":"' + id(90)), 'missing a referenced'],
    [raw.replace('"cash_out":25134,', ''), 'Incomplete'],
    [raw.replace('"venue_group":', '"missing":'), 'full ledger'],
  ]) {
    await select(page, contents)
    await expect(page.getByRole('alert')).toContainText(message)
    await expect(page.getByRole('button', { name: /^Restore / })).toHaveCount(0)
  }
  for (const records of Object.values(await snapshot(page))) expect(records).toEqual([])
})

test('restore cannot open a second live session alongside a local session', async ({ page }) => {
  await setup(page)
  await seed(page)
  const current = await page.evaluate(async cashId => {
    await window.db!.sessions.update(cashId, { endedAt: undefined, cashOut: undefined })
    const { createBackup } = await import('/src/lib/backup.ts')
    const file = await createBackup('test-user-id')
    const live = await window.db!.sessions.get(cashId)
    await window.db!.sessions.delete(cashId)
    await window.db!.sessions.add({ ...live!, id: crypto.randomUUID() })
    return file.json
  }, id(7))
  const before = await snapshot(page)
  await select(page, current)
  await expect(page.getByRole('alert')).toContainText('two live sessions')
  expect(await snapshot(page)).toEqual(before)
})

test('a newer deletion needs confirmation and a matching timestamp never overwrites local data', async ({ page }) => {
  await setup(page)
  await seed(page)
  const json = await download(page)
  await page.evaluate(async ids => {
    await window.db!.financialTransactions.update(ids.fee, { deletedAt: undefined, updatedAt: '2026-03-01T01:00:00Z' })
    await window.db!.sessions.update(ids.session, { notes: 'same version on device' })
  }, { fee: id(6), session: id(8) })
  await select(page, json)
  const restore = page.getByRole('button', { name: 'Restore 1 record', exact: true })
  await expect(restore).toBeDisabled()
  expect((await snapshot(page)).financialTransactions[2].deletedAt).toBeUndefined()
  await page.getByRole('checkbox').check()
  await restore.click()
  await expect(page.getByText(/Restored 1 locally/)).toBeVisible()
  const rows = await snapshot(page)
  expect(rows.financialTransactions[2]).toEqual({ ...ledger.financialTransactions[2], _dirty: true })
  expect(rows.sessions[1].notes).toBe('same version on device')
})
