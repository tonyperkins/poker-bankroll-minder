import Dexie, { type Table } from 'dexie'
import type {
  VenueGroup,
  Venue,
  GameConfig,
  CashSession,
  TournamentSession,
  FinancialTransaction,
} from '@/types'

export type SyncStatus = 'synced' | 'pending' | 'error'

export interface LocalVenueGroup extends VenueGroup {
  _syncStatus: SyncStatus
}
export interface LocalVenue extends Venue {
  _syncStatus: SyncStatus
}
export interface LocalGameConfig extends GameConfig {
  _syncStatus: SyncStatus
}
export interface LocalCashSession extends CashSession {
  _syncStatus: SyncStatus
}
export interface LocalTournamentSession extends TournamentSession {
  _syncStatus: SyncStatus
}
export interface LocalFinancialTransaction extends FinancialTransaction {
  _syncStatus: SyncStatus
}

class BankrollDb extends Dexie {
  venueGroups!: Table<LocalVenueGroup, string>
  venues!: Table<LocalVenue, string>
  gameConfigs!: Table<LocalGameConfig, string>
  cashSessions!: Table<LocalCashSession, string>
  tournamentSessions!: Table<LocalTournamentSession, string>
  financialTransactions!: Table<LocalFinancialTransaction, string>

  constructor() {
    super('bankroll-minder')

    this.version(1).stores({
      venueGroups:         'id, userId, _syncStatus',
      venues:              'id, userId, venueGroupId, _syncStatus',
      gameConfigs:         'id, userId, _syncStatus',
      cashSessions:        'id, userId, venueId, gameConfigId, startedAt, _syncStatus',
      tournamentSessions:  'id, userId, venueId, gameConfigId, startedAt, _syncStatus',
      financialTransactions: 'id, userId, venueId, venueGroupId, occurredAt, _syncStatus',
    })
  }
}

export const db = new BankrollDb()
