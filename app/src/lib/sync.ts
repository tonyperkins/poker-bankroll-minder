import type { Table } from 'dexie'
import { db } from './db'
import { supabase } from './supabase'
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

/** Mutex — prevents overlapping sync cycles from the interval timer,
 *  the `online` event, and `scheduleSync()` debounce. */
let _syncing = false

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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const ENTITIES: EntitySync<any>[] = [
  venueGroupSync,
  venueSync,
  gameConfigSync,
  transactionSync,
  sessionSync,
]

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
    const parent = await parentTable.get(parentId)
    if (parent) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await parentTable.where('id').equals(parentId).modify((r: any) => { r._dirty = true })
      console.warn(`[sync] re-marked ${ENTITIES[guard.parentIdx].remote} [${parentId}] dirty — it exists locally but not in Supabase`)
    }
  }
}

/**
 * Ensure that every parent record referenced by a dirty child is itself dirty.
 * This catches parents that were created locally but never had `_dirty` set
 * (e.g. imported records), so they get pushed before their children are retried.
 */
async function ensureParentsDirty(): Promise<void> {
  // For each child entity type that has FK guards, scan dirty children and
  // re-mark any locally-present parent that isn't already dirty.
  for (const [childIdxStr, guards] of Object.entries(FK_GUARDS)) {
    const childIdx = Number(childIdxStr)
    const childTable = ENTITIES[childIdx].table()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dirtyChildren = await childTable.filter((r: any) => !!r._dirty).toArray()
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
      // Mark any locally-present parent that isn't dirty as dirty.
      for (const parentId of parentIds) {
        const parent = await parentTable.get(parentId)
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if (parent && !(parent as any)._dirty) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await parentTable.where('id').equals(parentId).modify((r: any) => { r._dirty = true })
          console.warn(`[sync] pre-marked ${ENTITIES[guard.parentIdx].remote} [${parentId}] dirty — referenced by dirty child but was not dirty itself`)
        }
      }
    }
  }
}

async function clearDirty<T extends { id: string; updatedAt: string }>(
  table: ReturnType<EntitySync<T>['table']>,
  records: T[]
): Promise<void> {
  await Promise.all(
    records.map((r) =>
      table.where('id').equals(r.id).modify((cur) => {
        const c = cur as T & { _dirty?: boolean }
        if (c.updatedAt === r.updatedAt) c._dirty = false
      })
    )
  )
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
async function pushEntity<T extends { id: string; updatedAt: string }>(
  e: EntitySync<T>,
  entityIdx: number,
  attemptedIds: Map<number, Set<string>>,
  confirmedIds: Map<number, Set<string>>
): Promise<Set<string>> {
  const pushed = new Set<string>()
  const table = e.table()
  const allDirty = await table.filter((r) => !!(r as T & { _dirty?: boolean })._dirty).toArray()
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

  const rows = ready.map((r) => e.toRow(r))
  const { error } = await supabase.from(e.remote).upsert(rows, { onConflict: 'id' })
  if (!error) {
    await clearDirty(table, ready)
    ready.forEach((r) => pushed.add(r.id))
    return pushed
  }

  // Bulk failed — fall back to per-record so valid rows still get through.
  console.warn(`[sync] bulk push ${e.remote} failed (${error.message}), retrying per-record`)
  for (let i = 0; i < ready.length; i++) {
    const { error: rowErr } = await supabase.from(e.remote).upsert([rows[i]], { onConflict: 'id' })
    if (!rowErr) {
      await clearDirty(table, [ready[i]])
      pushed.add(ready[i].id)
    } else {
      console.error(`[sync] push ${e.remote} [${ready[i].id}] skipped: ${rowErr.message}`)
      // If this was a FK violation, re-mark the parent dirty so it gets
      // pushed before this child is retried next cycle.
      if (rowErr.message.includes('foreign key constraint')) {
        await reMarkParentsDirty(rows[i], entityIdx)
      }
    }
  }
  return pushed
}

// Repair orphaned FK references that would block push.
// Venues may reference venue_groups that were hard-deleted before sync ran;
// null them out so the venue record can still be pushed.
async function repairOrphanedFKs(): Promise<void> {
  const existingGroupIds = new Set((await db.venueGroups.toArray()).map((g) => g.id))
  await db.venues
    .filter((v) => !!v.venueGroupId && !existingGroupIds.has(v.venueGroupId!))
    .modify({ venueGroupId: undefined, _dirty: true })
}

async function pullEntity<T extends { id: string; updatedAt: string }>(
  e: EntitySync<T>,
  userId: string
): Promise<void> {
  // Set an explicit high limit well above any realistic single-user dataset.
  // PostgREST caps at 1000 rows by default; without this the reconciliation step
  // below would delete every local row beyond that page as a false "orphan".
  const PULL_LIMIT = 10_000
  const { data, error } = await supabase
    .from(e.remote)
    .select('*')
    .eq('user_id', userId)
    .limit(PULL_LIMIT)

  if (error) {
    console.error(`[sync] pull ${e.remote} failed:`, error.message)
    return
  }

  // Safety gate: if the response is exactly at the limit we may be seeing a
  // truncated page.  Skip orphan-deletion in this case to avoid data loss.
  // This is an extremely unlikely edge-case for a single-user dataset but
  // protects against the worst outcome.
  const responseIsTruncated = data && data.length === PULL_LIMIT

  const table = e.table()
  const remoteIds = new Set<string>()

  // Upsert remote records into Dexie (last-write-wins by updatedAt).
  if (data && data.length > 0) {
    for (const row of data) {
      const remote = e.fromRow(row as Record<string, unknown>)
      remoteIds.add(remote.id)
      const local = await table.get(remote.id)
      // Compare as epoch-ms so format differences ("…Z" vs "…+00:00") don't matter.
      // Skip overwrite if local record is _dirty (unsent change) — keep the local version.
      const localRecord = local as (T & { _dirty?: boolean }) | undefined
      if (!local || (epochMs(remote.updatedAt) >= epochMs(local.updatedAt) && !localRecord?._dirty)) {
        await table.put(remote)
      }
    }
  }

  // Reconcile: remove local records that no longer exist in Supabase.
  // This handles hard-deletes (e.g. "Wipe All" on another device).
  // Guard: never delete records with _dirty — those are unsent local changes
  // that haven't been pushed yet (e.g. created offline).
  // Guard: skip if the response was potentially truncated (data-loss protection).
  if (responseIsTruncated) {
    console.warn(`[sync] pull ${e.remote}: response hit the limit (${PULL_LIMIT} rows) — skipping orphan reconciliation to prevent data loss`)
    return
  }

  const allLocal = await table.toArray() as (T & { userId?: string; _dirty?: boolean })[]
  const orphans: string[] = []
  for (const local of allLocal) {
    if (local.userId !== userId) continue   // skip other users' records
    if (remoteIds.has(local.id)) continue   // still exists remotely — keep
    if (local._dirty) continue              // unsent local change — keep
    orphans.push(local.id)
  }
  if (orphans.length > 0) {
    await table.bulkDelete(orphans)
    console.warn(`[sync] reconciled ${e.remote}: removed ${orphans.length} orphaned local record(s)`)
  }
}

export async function pushDirty(): Promise<void> {
  if (!navigator.onLine) return
  // Repair orphaned FKs (deleted parents) and ensure parents of dirty
  // children are themselves dirty so they get pushed first.
  await repairOrphanedFKs()
  await ensureParentsDirty()
  // attemptedIds: IDs that were dirty and tried this cycle (success or fail).
  // confirmedIds: IDs that successfully landed in Supabase this cycle.
  // Both maps are keyed by ENTITIES index. undefined = entity had no dirty rows.
  const attemptedIds = new Map<number, Set<string>>()
  const confirmedIds = new Map<number, Set<string>>()
  for (let i = 0; i < ENTITIES.length; i++) {
    const table = ENTITIES[i].table()
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const dirtyRows = await table.filter((r: any) => !!r._dirty).toArray()
    if (dirtyRows.length > 0) {
      attemptedIds.set(i, new Set(dirtyRows.map((r: { id: string }) => r.id)))
    }
    const pushed = await pushEntity(ENTITIES[i], i, attemptedIds, confirmedIds)
    if (pushed.size > 0) confirmedIds.set(i, pushed)
  }
}

export async function pullAll(userId: string): Promise<void> {
  if (!navigator.onLine) return
  for (const e of ENTITIES) {
    await pullEntity(e, userId)
  }
}

/** Full reconciliation cycle: push local changes, then pull remote winners.
 *  Protected by a mutex so overlapping calls (interval, online, debounce) are
 *  silently dropped instead of interleaving. */
export async function syncNow(userId: string): Promise<void> {
  if (_syncing) {
    console.warn('[sync] cycle already in progress — skipping')
    return
  }
  _syncing = true
  try {
    await pushDirty()
    await pullAll(userId)
  } finally {
    _syncing = false
  }
}

// ---------------------------------------------------------------------------
// Debounced scheduler — called by the data-access layer after every write.
// ---------------------------------------------------------------------------

let pending: ReturnType<typeof setTimeout> | null = null

export function scheduleSync(delayMs = 1500): void {
  if (pending) clearTimeout(pending)
  pending = setTimeout(() => {
    pending = null
    if (_syncing) return  // don't pile up behind a running cycle
    pushDirty().catch((err) => console.error('[sync] scheduled push failed:', err))
  }, delayMs)
}
