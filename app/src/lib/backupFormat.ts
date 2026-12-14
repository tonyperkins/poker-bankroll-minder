import * as v from 'valibot'
import { ledgerStores } from './sync'
import type { LocalFinancialTransaction, LocalGameConfig, LocalSession, LocalVenue, LocalVenueGroup } from './db'

export type Ledger = {
  venueGroups: LocalVenueGroup[]
  venues: LocalVenue[]
  gameConfigs: LocalGameConfig[]
  financialTransactions: LocalFinancialTransaction[]
  sessions: LocalSession[]
}

export const storeNames = Object.keys(ledgerStores) as (keyof Ledger)[]
const format = 'poker-bankroll-minder'
const timestamp = v.pipe(v.string(), v.isoTimestamp(), v.check(value => {
  const day = value.slice(0, 10)
  return Number.isFinite(Date.parse(value)) && new Date(day).toISOString().startsWith(day)
}))
const id = v.pipe(v.string(), v.uuid(), v.check(value => value === value.toLowerCase()))
const text = v.optional(v.string())
const cents = v.pipe(v.number(), v.safeInteger(), v.minValue(0))
const positive = v.pipe(cents, v.minValue(1))
const base = {
  id, userId: v.pipe(v.string(), v.nonEmpty()), createdAt: timestamp, updatedAt: timestamp,
  deletedAt: v.optional(timestamp), _dirty: v.optional(v.boolean()),
}
const named = { ...base, name: v.pipe(v.string(), v.nonEmpty()), notes: text, isArchived: v.boolean() }
const item = { id: v.pipe(v.string(), v.nonEmpty()), amount: positive }

function unique(rows: { id: string }[]) {
  return new Set(rows.map(row => row.id)).size === rows.length
}

const session = {
  ...base, venueId: id, gameConfigId: id, startedAt: timestamp, endedAt: v.optional(timestamp),
  notes: text,
  expenses: v.pipe(v.array(v.strictObject({
    ...item, type: v.picklist(['tips', 'food_drink', 'transportation', 'other']), notes: text,
  })), v.check(rows => unique(rows))),
}

const tablesSchema = v.strictObject({
  venueGroups: v.array(v.strictObject(named)),
  venues: v.array(v.strictObject({
    ...named, venueGroupId: v.optional(id), currency: v.picklist(['USD', 'EUR', 'GBP']),
    currentHourlyRate: v.optional(cents), address: text, phone: text,
  })),
  gameConfigs: v.array(v.strictObject({
    ...base, name: text, isArchived: v.boolean(),
    gameFamily: v.picklist(['holdem', 'omaha', 'stud', 'draw', 'mixed']),
    bettingStructure: v.picklist(['no_limit', 'pot_limit', 'fixed_limit', 'spread_limit', 'cap_limit']),
    stakes: v.pipe(v.array(v.pipe(v.number(), v.finite(), v.minValue(0))), v.nonEmpty()),
  })),
  financialTransactions: v.array(v.strictObject({
    ...base, type: v.picklist(['membership', 'time_purchase']), amount: positive,
    venueId: v.optional(id), venueGroupId: v.optional(id), occurredAt: timestamp,
    periodStart: v.optional(timestamp), periodEnd: v.optional(timestamp), notes: text,
  })),
  sessions: v.array(v.pipe(v.variant('kind', [
    v.strictObject({
      ...session, kind: v.literal('cash'), cashOut: v.optional(cents),
      buyIns: v.pipe(v.array(v.strictObject({ ...item, occurredAt: timestamp })), v.nonEmpty(), v.check(rows => unique(rows))),
    }),
    v.strictObject({
      ...session, kind: v.literal('tournament'), tournamentName: text,
      entries: v.pipe(v.array(v.strictObject({
        ...item, type: v.picklist(['initial', 'reentry', 'rebuy', 'addon']), occurredAt: v.optional(timestamp),
      })), v.check(rows => unique(rows)), v.check(entries => entries.some(entry => entry.type === 'initial'))),
      payout: v.optional(v.strictObject({ amount: cents, place: v.optional(positive) })),
    }),
  ]), v.check(row => {
    const result = row.kind === 'cash' ? row.cashOut : row.payout
    return row.endedAt
      ? result !== undefined && Date.parse(row.endedAt) >= Date.parse(row.startedAt)
      : result === undefined
  }))),
})

function validateTables(input: unknown, userId: string): Ledger {
  const result = v.safeParse(tablesSchema, input, { abortEarly: true })
  if (!result.success) {
    const path = v.getDotPath(result.issues[0]) ?? 'tables'
    throw new Error(`Invalid ledger data at ${path}. Check the source file.`)
  }
  const tables = result.output
  for (const name of storeNames) {
    if (!unique(tables[name])) throw new Error(`Duplicate record ID in ${name}.`)
    if (tables[name].some(row => row.userId !== userId)) throw new Error('This backup contains another account’s data.')
  }

  const groups = new Set(tables.venueGroups.map(row => row.id))
  const venues = new Set(tables.venues.map(row => row.id))
  const games = new Set(tables.gameConfigs.map(row => row.id))
  if (tables.venues.some(row => row.venueGroupId && !groups.has(row.venueGroupId)) ||
      tables.financialTransactions.some(row => (row.venueId && !venues.has(row.venueId)) ||
        (row.venueGroupId && !groups.has(row.venueGroupId))) ||
      tables.sessions.some(row => !venues.has(row.venueId) || !games.has(row.gameConfigId))) {
    throw new Error('This backup is missing a referenced venue, venue group or game.')
  }
  return tables
}

async function checksum(payload: object) {
  if (!crypto.subtle) throw new Error('Open the app over HTTPS to use device backups.')
  // Object key order can change during validation. Array order is significant.
  const canonical = JSON.stringify(payload, (_, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0))
  })
  const bytes = new TextEncoder().encode(canonical)
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function encodeBackup(tables: Ledger, userId: string) {
  const payload = { format, version: 2, exportedAt: new Date().toISOString(), userId, tables }
  const json = JSON.stringify({ ...payload, checksum: await checksum(payload) })
  // Even a legacy record that fails current validation deserves a rescue copy.
  let warning = ''
  try {
    validateTables(tables, userId)
  } catch (error) {
    warning = `Keep this file for manual recovery. Automatic restore is unavailable. ${(error as Error).message}`
  }
  return { json, warning }
}

const dailyRows = v.array(v.record(v.string(), v.unknown()))
const dailySchema = v.strictObject({
  version: v.literal(1), exportedAt: timestamp,
  tables: v.strictObject({
    venue_group: dailyRows, venue: dailyRows, game_config: dailyRows,
    financial_transaction: dailyRows, session: dailyRows,
  }),
})

// A normal sync tolerates defaults. In a recovery file, an omitted column or
// coerced value (e.g. a missing fee becoming zero) must fail the entire preview.
function decodeRows<T>(rows: Record<string, unknown>[], codec: {
  fromRow: (raw: Record<string, unknown>) => T
  toRow: (row: T) => Record<string, unknown>
  remote: string
}) {
  return rows.map((raw, index) => {
    const local = codec.fromRow(raw)
    const encoded = codec.toRow(local)
    if (Object.keys(raw).length !== Object.keys(encoded).length ||
        Object.keys(encoded).some(key => raw[key] !== encoded[key])) {
      throw new Error(`Incomplete or incompatible ${codec.remote} row ${index + 1}.`)
    }
    return local
  })
}

export async function decodeBackup(json: string, userId: string) {
  let input: unknown
  try {
    input = JSON.parse(json)
  } catch {
    throw new Error('This file is not valid JSON. Select an unzipped ledger backup.')
  }
  const file = v.safeParse(v.strictObject({
    format: v.literal(format), version: v.literal(2), userId: v.string(),
    exportedAt: timestamp, tables: v.unknown(), checksum: v.string(),
  }), input)
  if (file.success) {
    if (file.output.userId !== userId) throw new Error('Sign in to the account that created this backup.')
    const { checksum: expected, ...payload } = file.output
    if (await checksum(payload) !== expected) throw new Error('Backup checksum failed. The file is damaged or has been edited.')
    return { source: 'Device backup', exportedAt: payload.exportedAt, tables: validateTables(payload.tables, userId) }
  }
  const daily = v.safeParse(dailySchema, input, { abortEarly: true })
  if (!daily.success) throw new Error('Choose a full ledger backup or a daily snapshot. Session exports and other file versions cannot be restored.')
  const raw = daily.output.tables
  const tables = validateTables({
    venueGroups: decodeRows(raw.venue_group, ledgerStores.venueGroups),
    venues: decodeRows(raw.venue, ledgerStores.venues),
    gameConfigs: decodeRows(raw.game_config, ledgerStores.gameConfigs),
    financialTransactions: decodeRows(raw.financial_transaction, ledgerStores.financialTransactions),
    sessions: decodeRows(raw.session, ledgerStores.sessions),
  }, userId)
  return { source: 'Daily snapshot', exportedAt: daily.output.exportedAt, tables }
}
