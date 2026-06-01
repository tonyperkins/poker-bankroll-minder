import type { Table } from 'dexie'
import { db } from './db'
import { supabase } from './supabase'

async function pushTable<T extends { id: string }>(
  table: Table<T & { _syncStatus: string }, string>,
  supabaseTable: string
): Promise<void> {
  const pending = await table.where('_syncStatus').equals('pending').toArray()
  if (pending.length === 0) return

  for (const record of pending) {
    const { _syncStatus: _s, ...data } = record as T & { _syncStatus: string }
    const { error } = await supabase.from(supabaseTable).upsert(toSnakeCase(data))
    if (error) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await table.update(record.id, { _syncStatus: 'error' } as any)
    } else {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await table.update(record.id, { _syncStatus: 'synced' } as any)
    }
  }
}

// Simple camelCase → snake_case converter for top-level keys
function toSnakeCase(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k.replace(/([A-Z])/g, '_$1').toLowerCase(),
      v,
    ])
  )
}

export async function syncToSupabase(): Promise<void> {
  if (!navigator.onLine) return

  await Promise.all([
    pushTable(db.venueGroups, 'venue_groups'),
    pushTable(db.venues, 'venues'),
    pushTable(db.gameConfigs, 'game_configs'),
    pushTable(db.cashSessions, 'sessions'),
    pushTable(db.tournamentSessions, 'sessions'),
    pushTable(db.financialTransactions, 'financial_transactions'),
  ])
}

// Pull latest data from Supabase into local Dexie cache
export async function pullFromSupabase(userId: string): Promise<void> {
  if (!navigator.onLine) return

  const [
    { data: venueGroups },
    { data: venues },
    { data: gameConfigs },
    { data: sessions },
    { data: transactions },
  ] = await Promise.all([
    supabase.from('venue_groups').select('*').eq('user_id', userId),
    supabase.from('venues').select('*').eq('user_id', userId),
    supabase.from('game_configs').select('*').eq('user_id', userId),
    supabase.from('sessions').select(`
      *,
      cash_session_details(*),
      tournament_session_details(*),
      buy_ins(*),
      tournament_entries(*),
      session_expenses(*)
    `).eq('user_id', userId),
    supabase.from('financial_transactions').select('*').eq('user_id', userId),
  ])

  if (venueGroups) {
    await db.venueGroups.bulkPut(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      venueGroups.map(r => ({ ...toCamelCase(r), _syncStatus: 'synced' as const })) as any
    )
  }
  if (venues) {
    await db.venues.bulkPut(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      venues.map(r => ({ ...toCamelCase(r), _syncStatus: 'synced' as const })) as any
    )
  }
  if (gameConfigs) {
    await db.gameConfigs.bulkPut(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      gameConfigs.map(r => ({ ...toCamelCase(r), _syncStatus: 'synced' as const })) as any
    )
  }
  if (sessions) {
    const cash = sessions.filter(s => s.session_type === 'cash')
    const tournament = sessions.filter(s => s.session_type === 'tournament')

    await db.cashSessions.bulkPut(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      cash.map(s => {
        const camel = toCamelCase(s);
        return {
          ...camel,
          type: 'cash' as const,
          buyIns: (s.buy_ins ?? []).map(toCamelCase),
          expenses: (s.session_expenses ?? []).map(toCamelCase),
          cashOut: s.cash_session_details?.cash_out ?? undefined,
          _syncStatus: 'synced' as const,
        };
      }) as any
    )

    await db.tournamentSessions.bulkPut(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      tournament.map(s => {
        const camel = toCamelCase(s);
        return {
          ...camel,
          type: 'tournament' as const,
          entries: (s.tournament_entries ?? []).map(toCamelCase),
          expenses: (s.session_expenses ?? []).map(toCamelCase),
          tournamentName: s.tournament_session_details?.tournament_name ?? undefined,
          payout: s.tournament_session_details?.payout_amount != null
            ? { amount: s.tournament_session_details.payout_amount, place: s.tournament_session_details.payout_place }
            : undefined,
          _syncStatus: 'synced' as const,
        };
      }) as any
    )
  }
  if (transactions) {
    await db.financialTransactions.bulkPut(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      transactions.map(r => ({ ...toCamelCase(r), _syncStatus: 'synced' as const })) as any
    )
  }
}

function toCamelCase(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase()),
      v,
    ])
  )
}
