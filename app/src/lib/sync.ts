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

async function pushEntity<T extends { id: string; updatedAt: string }>(
  e: EntitySync<T>
): Promise<void> {
  const table = e.table()
  // Tiny dataset → scan + filter rather than index a boolean.
  const dirty = await table.filter((r) => !!(r as T & { _dirty?: boolean })._dirty).toArray()
  if (dirty.length === 0) return

  const rows = dirty.map((r) => e.toRow(r))
  const { error } = await supabase.from(e.remote).upsert(rows, { onConflict: 'id' })
  if (!error) {
    // Clear _dirty only on the rows we successfully pushed, and only if they
    // haven't been touched again since (updatedAt unchanged).
    await clearDirty(table, dirty)
    return
  }

  // Bulk failed — fall back to per-record so valid rows still get through.
  // FK-violated records (orphaned references from deleted parents) are logged
  // and skipped rather than blocking the entire entity type.
  console.warn(`[sync] bulk push ${e.remote} failed (${error.message}), retrying per-record`)
  for (let i = 0; i < dirty.length; i++) {
    const { error: rowErr } = await supabase.from(e.remote).upsert([rows[i]], { onConflict: 'id' })
    if (!rowErr) {
      await clearDirty(table, [dirty[i]])
    } else {
      console.error(`[sync] push ${e.remote} [${dirty[i].id}] skipped: ${rowErr.message}`)
    }
  }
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
  const { data, error } = await supabase.from(e.remote).select('*').eq('user_id', userId)
  if (error) {
    console.error(`[sync] pull ${e.remote} failed:`, error.message)
    return
  }
  if (!data || data.length === 0) return

  const table = e.table()
  for (const row of data) {
    const remote = e.fromRow(row as Record<string, unknown>)
    const local = await table.get(remote.id)
    // Last-write-wins by updatedAt. If the local copy has unsynced changes that
    // are newer, keep it (it will be pushed next cycle).
    if (!local || remote.updatedAt >= local.updatedAt) {
      await table.put(remote)
    }
  }
}

export async function pushDirty(): Promise<void> {
  if (!navigator.onLine) return
  await repairOrphanedFKs()
  for (const e of ENTITIES) {
    await pushEntity(e)
  }
}

export async function pullAll(userId: string): Promise<void> {
  if (!navigator.onLine) return
  for (const e of ENTITIES) {
    await pullEntity(e, userId)
  }
}

/** Full reconciliation cycle: push local changes, then pull remote winners. */
export async function syncNow(userId: string): Promise<void> {
  await pushDirty()
  await pullAll(userId)
}

// ---------------------------------------------------------------------------
// Debounced scheduler — called by the data-access layer after every write.
// ---------------------------------------------------------------------------

let pending: ReturnType<typeof setTimeout> | null = null

export function scheduleSync(delayMs = 1500): void {
  if (pending) clearTimeout(pending)
  pending = setTimeout(() => {
    pending = null
    pushDirty().catch((err) => console.error('[sync] scheduled push failed:', err))
  }, delayMs)
}
