import type { Table } from 'dexie'
import { db } from './db'
import { clientReady } from './supabase'
import type {
  LocalVenueGroup,
  LocalVenue,
  LocalGameConfig,
  LocalSession,
  LocalFinancialTransaction,
} from './db'

// ---------------------------------------------------------------------------
// The sync engine (spec §4.3)
//
// Push:  find all `_dirty` local rows, upsert(onConflict:id) to Supabase
//        (idempotent), then clear `_dirty`.
// Pull:  fetch all rows for the user and apply last-write-wins by `updatedAt`,
//        whole-record. Soft deletes (`deletedAt`) propagate like any change.
//
// The UI never calls Supabase directly. It writes Dexie + sets `_dirty`, then
// calls `scheduleSync()`. This module is the only thing that touches the
// network for data. The dataset is tiny (single user), so we pull everything
// each cycle rather than tracking incremental cursors — simpler and robust.
// ---------------------------------------------------------------------------

/** Parse an ISO-8601 or PostgreSQL timestamptz string to epoch milliseconds.
 *  This normalises format differences ("...Z" vs "...+00:00") so comparisons
 *  are always value-based, not lexicographic. */
function epochMs(ts: string): number {
  return new Date(ts).getTime()
}

async function getSupabase() {
  const client = await clientReady
  if (!client) throw new Error('Check the connection and project configuration.')
  return client
}

interface SyncRecord {
  id: string
  userId: string
  updatedAt: string
  _dirty?: boolean
}

interface EntitySync<TLocal extends { id: string; updatedAt: string }> {
  table: () => Table<TLocal, string>
  remote: string
  toRow: (rec: TLocal) => Record<string, unknown>
  fromRow: (row: Record<string, unknown>) => TLocal
}

const nullable = <T>(v: T | undefined): T | null => (v === undefined ? null : v)

// -- Venue Group -------------------------------------------------------------

const venueGroupSync: EntitySync<LocalVenueGroup> = {
  table: () => db.venueGroups,
  remote: 'venue_group',
  toRow: (r) => ({
    id: r.id,
    user_id: r.userId,
    name: r.name,
    notes: nullable(r.notes),
    is_archived: r.isArchived,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
    deleted_at: nullable(r.deletedAt),
  }),
  fromRow: (row) => ({
    id: row.id as string,
    userId: row.user_id as string,
    name: row.name as string,
    notes: (row.notes as string) ?? undefined,
    isArchived: !!row.is_archived,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    deletedAt: (row.deleted_at as string) ?? undefined,
    _dirty: false,
  }),
}

// -- Venue -------------------------------------------------------------------

const venueSync: EntitySync<LocalVenue> = {
  table: () => db.venues,
  remote: 'venue',
  toRow: (r) => ({
    id: r.id,
    user_id: r.userId,
    venue_group_id: nullable(r.venueGroupId),
    name: r.name,
    address: nullable(r.address),
    phone: nullable(r.phone),
    currency: r.currency,
    current_hourly_rate: nullable(r.currentHourlyRate),
    notes: nullable(r.notes),
    is_archived: r.isArchived,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
    deleted_at: nullable(r.deletedAt),
  }),
  fromRow: (row) => ({
    id: row.id as string,
    userId: row.user_id as string,
    venueGroupId: (row.venue_group_id as string) ?? undefined,
    name: row.name as string,
    address: (row.address as string) ?? undefined,
    phone: (row.phone as string) ?? undefined,
    currency: (row.currency as LocalVenue['currency']) ?? 'USD',
    currentHourlyRate: (row.current_hourly_rate as number) ?? undefined,
    notes: (row.notes as string) ?? undefined,
    isArchived: !!row.is_archived,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    deletedAt: (row.deleted_at as string) ?? undefined,
    _dirty: false,
  }),
}

// -- Game Config -------------------------------------------------------------

const gameConfigSync: EntitySync<LocalGameConfig> = {
  table: () => db.gameConfigs,
  remote: 'game_config',
  toRow: (r) => ({
    id: r.id,
    user_id: r.userId,
    name: nullable(r.name),
    game_family: r.gameFamily,
    betting_structure: r.bettingStructure,
    stakes: r.stakes,
    is_archived: r.isArchived,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
    deleted_at: nullable(r.deletedAt),
  }),
  fromRow: (row) => ({
    id: row.id as string,
    userId: row.user_id as string,
    name: (row.name as string) ?? undefined,
    gameFamily: row.game_family as LocalGameConfig['gameFamily'],
    bettingStructure: row.betting_structure as LocalGameConfig['bettingStructure'],
    stakes: (row.stakes as number[]) ?? [],
    isArchived: !!row.is_archived,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    deletedAt: (row.deleted_at as string) ?? undefined,
    _dirty: false,
  }),
}

// -- Financial Transaction ---------------------------------------------------

const transactionSync: EntitySync<LocalFinancialTransaction> = {
  table: () => db.financialTransactions,
  remote: 'financial_transaction',
  toRow: (r) => ({
    id: r.id,
    user_id: r.userId,
    type: r.type,
    amount: r.amount,
    venue_id: nullable(r.venueId),
    venue_group_id: nullable(r.venueGroupId),
    occurred_at: r.occurredAt,
    period_start: nullable(r.periodStart),
    period_end: nullable(r.periodEnd),
    notes: nullable(r.notes),
    created_at: r.createdAt,
    updated_at: r.updatedAt,
    deleted_at: nullable(r.deletedAt),
  }),
  fromRow: (row) => ({
    id: row.id as string,
    userId: row.user_id as string,
    type: row.type as LocalFinancialTransaction['type'],
    amount: (row.amount as number) ?? 0,
    venueId: (row.venue_id as string) ?? undefined,
    venueGroupId: (row.venue_group_id as string) ?? undefined,
    occurredAt: row.occurred_at as string,
    periodStart: (row.period_start as string) ?? undefined,
    periodEnd: (row.period_end as string) ?? undefined,
    notes: (row.notes as string) ?? undefined,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
    deletedAt: (row.deleted_at as string) ?? undefined,
    _dirty: false,
  }),
}

// -- Session (embedded collections as JSONB) ---------------------------------

const sessionSync: EntitySync<LocalSession> = {
  table: () => db.sessions,
  remote: 'session',
  toRow: (r) => {
    const base: Record<string, unknown> = {
      id: r.id,
      user_id: r.userId,
      kind: r.kind,
      venue_id: r.venueId,
      game_config_id: r.gameConfigId,
      started_at: r.startedAt,
      ended_at: nullable(r.endedAt),
      expenses: r.expenses ?? [],
      notes: nullable(r.notes),
      buy_ins: null,
      cash_out: null,
      tournament_name: null,
      entries: null,
      payout: null,
      created_at: r.createdAt,
      updated_at: r.updatedAt,
      deleted_at: nullable(r.deletedAt),
    }
    if (r.kind === 'cash') {
      base.buy_ins = r.buyIns ?? []
      base.cash_out = nullable(r.cashOut)
    } else {
      base.tournament_name = nullable(r.tournamentName)
      base.entries = r.entries ?? []
      base.payout = nullable(r.payout)
    }
    return base
  },
  fromRow: (row): LocalSession => {
    const base = {
      id: row.id as string,
      userId: row.user_id as string,
      venueId: row.venue_id as string,
      gameConfigId: row.game_config_id as string,
      startedAt: row.started_at as string,
      endedAt: (row.ended_at as string) ?? undefined,
      expenses: (row.expenses as LocalSession['expenses']) ?? [],
      notes: (row.notes as string) ?? undefined,
      createdAt: row.created_at as string,
      updatedAt: row.updated_at as string,
      deletedAt: (row.deleted_at as string) ?? undefined,
      _dirty: false,
    }
    if (row.kind === 'tournament') {
      return {
        ...base,
        kind: 'tournament',
        tournamentName: (row.tournament_name as string) ?? undefined,
        entries: (row.entries as LocalTournamentEntries) ?? [],
        payout: (row.payout as LocalSessionPayout) ?? undefined,
      }
    }
    return {
      ...base,
      kind: 'cash',
      buyIns: (row.buy_ins as LocalBuyIns) ?? [],
      cashOut: (row.cash_out as number) ?? undefined,
    }
  },
}

type LocalBuyIns = (LocalCashSessionShape)['buyIns']
type LocalCashSessionShape = Extract<LocalSession, { kind: 'cash' }>
type LocalTournamentShape = Extract<LocalSession, { kind: 'tournament' }>
type LocalTournamentEntries = LocalTournamentShape['entries']
type LocalSessionPayout = LocalTournamentShape['payout']

// ---------------------------------------------------------------------------
// Generic push / pull over the entity registry
// ---------------------------------------------------------------------------

// Keep dependency order for FK_GUARDS. Daily backups use these same row codecs.
export const ledgerStores = {
  venueGroups: venueGroupSync,
  venues: venueSync,
  gameConfigs: gameConfigSync,
  financialTransactions: transactionSync,
  sessions: sessionSync,
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ENTITIES: EntitySync<any>[] = Object.values(ledgerStores)

// FK dependency map: for each entity, which FK field on the row must be present
// in the set of confirmed-pushed IDs for the named entity (by ENTITIES index).
interface FKGuard {
  /** Index into ENTITIES for the parent entity. */
  parentIdx: number
  /** Key on the mapped row that contains the parent's id (nullable). */
  rowKey: string
}

// venueGroupSync=0, venueSync=1, gameConfigSync=2, transactionSync=3, sessionSync=4
const FK_GUARDS: Record<number, FKGuard[]> = {
  1: [{ parentIdx: 0, rowKey: 'venue_group_id' }],                              // venue → venue_group
  3: [{ parentIdx: 0, rowKey: 'venue_group_id' }, { parentIdx: 1, rowKey: 'venue_id' }], // transaction → both
  4: [{ parentIdx: 1, rowKey: 'venue_id' }, { parentIdx: 2, rowKey: 'game_config_id' }], // session → venue + game_config
}

/**
 * When a child record fails to push due to a FK violation, mark the referenced
 * parent record(s) as dirty in Dexie so they are pushed on the next cycle.
 * This repairs the case where a parent exists locally but was never synced
 * to Supabase (e.g. created offline without `_dirty = true`).
 */
async function reMarkParentsDirty(
  row: Record<string, unknown>,
  entityIdx: number
): Promise<void> {
  const guards = FK_GUARDS[entityIdx] ?? []
  for (const guard of guards) {
    const parentId = row[guard.rowKey] as string | null | undefined
    if (!parentId) continue
    const parentTable = ENTITIES[guard.parentIdx].table()
    await parentTable.where('id').equals(parentId).and(parent => parent.userId === row.user_id)
      .modify(parent => { parent._dirty = true })
  }
}

/**
 * Ensure that every parent record referenced by a dirty child is itself dirty.
 * This catches parents that were created locally but never had `_dirty` set
 * (e.g. imported records), so they get pushed before their children are retried.
 */
async function ensureParentsDirty(userId: string): Promise<void> {
  // For each child entity type that has FK guards, scan dirty children and
  // re-mark any locally-present parent that isn't already dirty.
  for (const [childIdxStr, guards] of Object.entries(FK_GUARDS).reverse()) {
    const childIdx = Number(childIdxStr)
    const childTable = ENTITIES[childIdx].table()
    const dirtyChildren = await childTable.where('userId').equals(userId).filter(r => !!r._dirty).toArray()
    if (dirtyChildren.length === 0) continue
    for (const guard of guards) {
      const parentTable = ENTITIES[guard.parentIdx].table()
      // Collect unique non-null parent IDs referenced by dirty children.
      const parentIds = new Set<string>()
      for (const child of dirtyChildren) {
        const row = ENTITIES[childIdx].toRow(child)
        const parentId = row[guard.rowKey] as string | null | undefined
        if (parentId) parentIds.add(parentId)
      }
      await parentTable.where('id').anyOf([...parentIds])
        .and(parent => parent.userId === userId && !parent._dirty)
        .modify(parent => { parent._dirty = true })
    }
  }
}

async function sendRows<T extends SyncRecord>(e: EntitySync<T>, records: T[]) {
  const client = await getSupabase()
  const { data, error } = await client.from(e.remote)
    .upsert(records.map(e.toRow), { onConflict: 'id' }).select('*')
  if (error) {
    if (error.code?.startsWith('22') || error.code?.startsWith('23')) return error
    throw new Error(`Could not upload ${e.remote}. Retry in Account.`)
  }
  if (!Array.isArray(data) || data.length !== records.length) {
    throw new Error(`Incomplete ${e.remote} acknowledgement. Changes remain pending.`)
  }

  // The newer-writes trigger can return the existing server winner instead.
  const winners = new Map<string, T>()
  for (const row of data) {
    const winner = e.fromRow(row)
    winners.set(winner.id, winner)
  }
  const table = e.table()
  await db.transaction('rw', table, async () => {
    const current = await table.bulkGet(records.map(r => r.id))
    const confirmed: T[] = []
    records.forEach((sent, i) => {
      const winner = winners.get(sent.id)
      if (!winner || winner.userId !== sent.userId || !(epochMs(winner.updatedAt) >= epochMs(sent.updatedAt))) {
        throw new Error(`Incomplete ${e.remote} acknowledgement. Changes remain pending.`)
      }
      if (current[i]?.updatedAt === sent.updatedAt && current[i]?.userId === sent.userId) confirmed.push(winner)
    })
    if (confirmed.length) await table.bulkPut(confirmed)
  })
  return null
}

/**
 * Push all dirty records for one entity.
 * @param attemptedIds - map from entity index → set of IDs that were dirty
 *   and attempted this cycle (whether they succeeded or not).
 * @param confirmedIds - map from entity index → set of IDs that successfully
 *   landed in Supabase this cycle.
 *
 * A child record is deferred only when its parent FK ID was *attempted* this
 * cycle (i.e. the parent had a dirty record for that ID) but did NOT land
 * successfully. If the parent had no dirty records for that ID (already
 * clean/previously synced), the child is pushed normally.
 *
 * @returns the set of IDs successfully pushed (to be added to confirmedIds).
 */
async function pushEntity<T extends SyncRecord>(
  e: EntitySync<T>,
  allDirty: T[],
  entityIdx: number,
  attemptedIds: Map<number, Set<string>>,
  confirmedIds: Map<number, Set<string>>
): Promise<Set<string>> {
  const pushed = new Set<string>()
  if (allDirty.length === 0) return pushed

  const guards = FK_GUARDS[entityIdx] ?? []

  const ready: T[] = []
  const deferred: T[] = []
  for (const rec of allDirty) {
    const row = e.toRow(rec)
    let blocked = false
    for (const guard of guards) {
      const parentId = row[guard.rowKey]
      if (parentId == null) continue // nullable FK — no constraint
      const parentAttempted = attemptedIds.get(guard.parentIdx)
      const parentConfirmed = confirmedIds.get(guard.parentIdx)
      // Block only if: parent was attempted this cycle (dirty) AND that specific
      // ID didn't land. If parentAttempted is undefined, parent had no dirty
      // records → FK is already in Supabase → safe to push.
      if (
        parentAttempted?.has(parentId as string) &&
        !parentConfirmed?.has(parentId as string)
      ) {
        blocked = true
        break
      }
    }
    if (blocked) {
      deferred.push(rec)
    } else {
      ready.push(rec)
    }
  }

  if (deferred.length > 0) {
    console.warn(
      `[sync] deferred ${deferred.length} ${e.remote} record(s) — parent push failed this cycle; will retry next cycle`
    )
  }

  if (ready.length === 0) return pushed

  for (let i = 0; i < ready.length; i += 100) {
    const batch = ready.slice(i, i + 100)
    const error = await sendRows(e, batch)
    if (!error) {
      batch.forEach(r => pushed.add(r.id))
      continue
    }
    // Isolate invalid rows without clearing the rest of the pending queue.
    for (const record of batch) {
      const failure = batch.length === 1 ? error : await sendRows(e, [record])
      if (!failure) pushed.add(record.id)
      else if (failure.code === '23503') await reMarkParentsDirty(e.toRow(record), entityIdx)
    }
  }
  return pushed
}

async function pullEntity<T extends SyncRecord>(
  entity: EntitySync<T>, userId: string, uploaded?: Set<string>
) {
  const client = await getSupabase()
  const table = entity.table()
  const before = await table.where('userId').equals(userId).toArray()
  const versions = new Map(before.filter(row => !row._dirty).map(row => [row.id, row.updatedAt]))
  const rows = new Map<string, T>()
  let total: number | null = null
  const incomplete = new Error(`Incomplete ${entity.remote} download. Local history retained.`)
  do {
    const { data, error, count } = await client.from(entity.remote)
      .select('*', { count: 'exact' })
      .eq('user_id', userId)
      .order('id')
      .range(rows.size, rows.size + 499)
    if (error || !Array.isArray(data) || count === null || !Number.isSafeInteger(count) ||
        (total !== null && total !== count) || (!data.length && rows.size < count)) throw incomplete
    total = count
    for (const row of data) {
      const record = entity.fromRow(row)
      if (record.userId !== userId || !record.id || rows.has(record.id) ||
          !Number.isFinite(epochMs(record.updatedAt))) throw incomplete
      rows.set(record.id, record)
    }
  } while (rows.size < total)
  if (rows.size !== total) throw incomplete
  const missing = [...(uploaded ?? [])].filter(id => !rows.has(id))
  if (missing.length) {
    await table.where('id').anyOf(missing).and(row => row.userId === userId)
      .modify(row => { row._dirty = true })
    throw incomplete
  }

  return async () => {
    const current = await table.where('userId').equals(userId).toArray()
    const local = new Map(current.map(row => [row.id, row]))
    const changes = [...rows.values()].filter(remote => {
      const existing = local.get(remote.id)
      return !existing || (!existing._dirty && epochMs(remote.updatedAt) > epochMs(existing.updatedAt))
    })
    const inserts = changes.filter(row => !local.has(row.id))
    const updates = changes.filter(row => local.has(row.id))
    const orphans = current.filter(row => !row._dirty && !rows.has(row.id) &&
      versions.get(row.id) === row.updatedAt)
    if (inserts.length) await table.bulkAdd(inserts)
    if (updates.length) await table.bulkPut(updates)
    if (orphans.length) await table.bulkDelete(orphans.map(row => row.id))
  }
}

const tables = ENTITIES.map(entity => entity.table())

export async function countDirty(userId: string) {
  const counts = await Promise.all(tables.map(table =>
    table.where('userId').equals(userId).filter(row => !!row._dirty).count()))
  return counts.reduce((total, count) => total + count, 0)
}

async function pushDirty(userId: string) {
  await db.transaction('rw', tables, async () => {
    const groups = new Set(await db.venueGroups.where('userId').equals(userId).primaryKeys())
    await db.venues.where('userId').equals(userId)
      .filter(venue => !!venue._dirty && !!venue.venueGroupId && !groups.has(venue.venueGroupId))
      .modify(venue => {
        venue.venueGroupId = undefined
        venue.updatedAt = new Date(Math.max(Date.now(), epochMs(venue.updatedAt) + 1)).toISOString()
      })
    await ensureParentsDirty(userId)
  })
  const attempted = new Map<number, Set<string>>()
  const confirmed = new Map<number, Set<string>>()
  const failures: string[] = []
  for (const [index, entity] of ENTITIES.entries()) {
    const dirty = await entity.table().where('userId').equals(userId).filter(row => !!row._dirty).toArray()
    if (!dirty.length) continue
    attempted.set(index, new Set(dirty.map(row => row.id)))
    const pushed = await pushEntity(entity, dirty, index, attempted, confirmed)
    confirmed.set(index, pushed)
    if (pushed.size !== dirty.length) failures.push(entity.remote)
  }
  if (failures.length) throw new Error(`Changes pending for ${failures.join(', ')}. Retry in Account.`)
  return confirmed
}

async function checkSession(userId: string) {
  const client = await getSupabase()
  const { data, error } = await client.auth.getSession()
  if (error || data.session?.user.id !== userId) {
    throw new Error('Could not verify your session. Reconnect or sign in again to sync.')
  }
}

export type SyncResult =
  | { state: 'success' | 'offline' | 'pending' }
  | { state: 'error'; message: string }

async function reconcile(userId: string): Promise<SyncResult> {
  if (!navigator.onLine) return { state: 'offline' }
  try {
    await checkSession(userId)
    const confirmed = await pushDirty(userId)
    const apply: Array<() => Promise<void>> = []
    for (const [index, entity] of ENTITIES.entries()) {
      apply.push(await pullEntity(entity, userId, confirmed.get(index)))
    }
    await checkSession(userId)
    await db.transaction('rw', tables, async () => {
      for (const reconcileTable of apply) await reconcileTable()
    })
    return { state: await countDirty(userId) ? 'pending' : 'success' }
  } catch (error) {
    if (!navigator.onLine) return { state: 'offline' }
    return { state: 'error', message: error instanceof Error ? error.message : 'Sync failed. Please retry.' }
  }
}

let _syncing: Promise<SyncResult> | null = null
let activeUser: string | undefined
let repeat = false

export async function syncNow(userId: string): Promise<SyncResult> {
  if (_syncing) {
    if (activeUser === userId) {
      repeat = true
      return _syncing
    }
    await _syncing
    return syncNow(userId)
  }
  activeUser = userId
  _syncing = (async () => {
    let result: SyncResult
    do {
      repeat = false
      result = await reconcile(userId)
    } while (repeat)
    return result
  })().finally(() => { _syncing = null })
  return _syncing
}

let pending: ReturnType<typeof setTimeout> | undefined
let onWrite: (() => void) | undefined

export function onScheduledSync(callback: () => void) {
  onWrite = callback
  return () => {
    clearTimeout(pending)
    onWrite = undefined
  }
}

export function scheduleSync(delayMs = 1500): void {
  clearTimeout(pending)
  pending = setTimeout(() => onWrite?.(), delayMs)
}
