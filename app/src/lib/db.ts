import Dexie, { type Table } from 'dexie'
import type {
  VenueGroup,
  Venue,
  GameConfig,
  CashSession,
  TournamentSession,
  FinancialTransaction,
} from '@/types'

// `_dirty` is local-only: true means the record has unsynced local changes.
// It is never written to Supabase. (spec §4.3)
export interface LocalMeta {
  _dirty?: boolean
}

export type LocalVenueGroup = VenueGroup & LocalMeta
export type LocalVenue = Venue & LocalMeta
export type LocalGameConfig = GameConfig & LocalMeta
export type LocalCashSession = CashSession & LocalMeta
export type LocalTournamentSession = TournamentSession & LocalMeta
export type LocalSession = LocalCashSession | LocalTournamentSession
export type LocalFinancialTransaction = FinancialTransaction & LocalMeta

class BankrollDb extends Dexie {
  venueGroups!: Table<LocalVenueGroup, string>
  venues!: Table<LocalVenue, string>
  gameConfigs!: Table<LocalGameConfig, string>
  // Single table for both cash and tournament sessions, discriminated by `kind`.
  // Embedded collections (buyIns/entries/expenses/payout) live on the row — a
  // session is one atomic syncable unit. (spec §4.4)
  sessions!: Table<LocalSession, string>
  financialTransactions!: Table<LocalFinancialTransaction, string>

  constructor() {
    super('bankroll-minder')

    // v1: original split cash/tournament tables (pre-JSONB refactor).
    this.version(1).stores({
      venueGroups:         'id, userId, _syncStatus',
      venues:              'id, userId, venueGroupId, _syncStatus',
      gameConfigs:         'id, userId, _syncStatus',
      cashSessions:        'id, userId, venueId, gameConfigId, startedAt, _syncStatus',
      tournamentSessions:  'id, userId, venueId, gameConfigId, startedAt, _syncStatus',
      financialTransactions: 'id, userId, venueId, venueGroupId, occurredAt, _syncStatus',
    })

    // v2: unified `sessions` table; drop the split tables. The app was never
    // put into production use, so no data migration is performed — old local
    // rows (if any) are discarded with the dropped stores.
    //
    // Note: `_dirty` and `deletedAt` are intentionally NOT indexed. Boolean
    // indexing in Dexie is unreliable, and the dataset is tiny, so the sync
    // engine scans + filters instead.
    this.version(2).stores({
      venueGroups:         'id, userId',
      venues:              'id, userId, venueGroupId',
      gameConfigs:         'id, userId',
      cashSessions:        null,
      tournamentSessions:  null,
      sessions:            'id, userId, kind, venueId, gameConfigId, startedAt',
      financialTransactions: 'id, userId, venueId, venueGroupId, occurredAt',
    })
  }
}

export const db = new BankrollDb()
export type BankrollDatabase = typeof db

// Expose db on window for E2E testing (dev builds only — stripped from prod)
if (import.meta.env.DEV && typeof window !== 'undefined') {
  window.db = db
}
