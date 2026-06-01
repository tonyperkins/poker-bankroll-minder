import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import type { CashSession, BuyIn, SessionExpense } from '@/types'

function generateId() { return crypto.randomUUID() }

export function useCashSessions() {
  const { user } = useAuth()
  return useLiveQuery(
    () => user
      ? db.cashSessions.where('userId').equals(user.id).reverse().sortBy('startedAt')
      : [],
    [user?.id]
  ) ?? []
}

export function useOpenCashSession() {
  const { user } = useAuth()
  return useLiveQuery(
    () => user
      ? db.cashSessions.where('userId').equals(user.id).filter(s => !s.endedAt).first()
      : undefined,
    [user?.id]
  )
}

export async function startCashSession(
  userId: string,
  venueId: string,
  gameConfigId: string,
  initialBuyIn: number
): Promise<string> {
  const now = new Date().toISOString()
  const id = generateId()
  const session: CashSession & { _syncStatus: 'pending' } = {
    id,
    userId,
    type: 'cash',
    venueId,
    gameConfigId,
    startedAt: now,
    endedAt: undefined,
    buyIns: [{ amount: initialBuyIn, occurredAt: now }],
    expenses: [],
    createdAt: now,
    updatedAt: now,
    _syncStatus: 'pending',
  }

  await db.cashSessions.put(session)
  await syncCashSession(session)
  return id
}

export async function addBuyIn(sessionId: string, amount: number): Promise<void> {
  const session = await db.cashSessions.get(sessionId)
  if (!session) return
  const buyIn: BuyIn = { amount, occurredAt: new Date().toISOString() }
  const updated = { ...session, buyIns: [...session.buyIns, buyIn], updatedAt: new Date().toISOString(), _syncStatus: 'pending' as const }
  await db.cashSessions.put(updated)
  await syncCashSession(updated)
}

export async function addExpense(sessionId: string, expense: Omit<SessionExpense, 'id'>): Promise<void> {
  const session = await db.cashSessions.get(sessionId)
  if (!session) return
  const newExpense: SessionExpense = { ...expense, id: generateId() }
  const updated = { ...session, expenses: [...session.expenses, newExpense], updatedAt: new Date().toISOString(), _syncStatus: 'pending' as const }
  await db.cashSessions.put(updated)
  await syncCashSession(updated)
}

export async function closeCashSession(sessionId: string, cashOut: number, notes?: string): Promise<void> {
  const session = await db.cashSessions.get(sessionId)
  if (!session) return
  const updated = {
    ...session,
    cashOut,
    notes: notes || undefined,
    endedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    _syncStatus: 'pending' as const,
  }
  await db.cashSessions.put(updated)
  await syncCashSession(updated)
}

export async function removeBuyIn(sessionId: string, index: number): Promise<void> {
  const session = await db.cashSessions.get(sessionId)
  if (!session) return
  const buyIns = session.buyIns.filter((_, i) => i !== index)
  const updated = { ...session, buyIns, updatedAt: new Date().toISOString(), _syncStatus: 'pending' as const }
  await db.cashSessions.put(updated)
  await syncCashSession(updated)
}

export async function updateBuyIn(sessionId: string, index: number, amount: number): Promise<void> {
  const session = await db.cashSessions.get(sessionId)
  if (!session) return
  const buyIns = session.buyIns.map((b, i) => i === index ? { ...b, amount } : b)
  const updated = { ...session, buyIns, updatedAt: new Date().toISOString(), _syncStatus: 'pending' as const }
  await db.cashSessions.put(updated)
  await syncCashSession(updated)
}

export async function updateSessionTimes(sessionId: string, startedAt: string, endedAt: string): Promise<void> {
  const session = await db.cashSessions.get(sessionId)
  if (!session) return
  const updated = { ...session, startedAt, endedAt, updatedAt: new Date().toISOString(), _syncStatus: 'pending' as const }
  await db.cashSessions.put(updated)
  await syncCashSession(updated)
}

async function syncCashSession(session: CashSession): Promise<void> {
  const { error: sessionError } = await supabase.from('sessions').upsert({
    id: session.id,
    user_id: session.userId,
    session_type: 'cash',
    venue_id: session.venueId,
    game_config_id: session.gameConfigId,
    started_at: session.startedAt,
    ended_at: session.endedAt ?? null,
    notes: session.notes ?? null,
    created_at: session.createdAt,
    updated_at: session.updatedAt,
  })
  if (sessionError) { await db.cashSessions.update(session.id, { _syncStatus: 'error' } as any); return }

  await supabase.from('cash_session_details').upsert({
    session_id: session.id,
    cash_out: session.cashOut ?? null,
  })

  if (session.buyIns.length > 0) {
    await supabase.from('buy_ins').delete().eq('session_id', session.id)
    await supabase.from('buy_ins').insert(
      session.buyIns.map(b => ({ id: generateId(), session_id: session.id, amount: b.amount, occurred_at: b.occurredAt }))
    )
  }

  if (session.expenses.length > 0) {
    await supabase.from('session_expenses').delete().eq('session_id', session.id)
    await supabase.from('session_expenses').insert(
      session.expenses.map(e => ({ id: e.id, session_id: session.id, type: e.type, amount: e.amount, notes: e.notes ?? null }))
    )
  }

  await db.cashSessions.update(session.id, { _syncStatus: 'synced' } as any)
}
