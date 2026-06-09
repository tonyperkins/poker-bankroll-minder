import { useLiveQuery } from 'dexie-react-hooks'
import { db, type LocalCashSession, type LocalTournamentSession, type LocalSession } from '@/lib/db'
import { scheduleSync } from '@/lib/sync'
import { useAuth } from '@/lib/auth'
import { generateUUID } from '@/lib/uuid'
import type { BuyIn, CashSession, SessionExpense, TournamentEntry, TournamentEntryType } from '@/types'

function generateId() { return generateUUID() }
function now() { return new Date().toISOString() }

/** Thrown when starting a session while another is still open (v1: one at a time). */
export class OpenSessionError extends Error {
  constructor() {
    super('An active session is already in progress. Close it before starting a new one.')
    this.name = 'OpenSessionError'
  }
}

async function assertNoOpenSession(userId: string): Promise<void> {
  const all = await db.sessions.where('userId').equals(userId).toArray()
  const open = all.find((s) => !s.deletedAt && !s.endedAt)
  if (open) throw new OpenSessionError()
}

// ---------------------------------------------------------------------------
// Reads (live queries over Dexie). All exclude soft-deleted rows.
// ---------------------------------------------------------------------------

function byUser<T extends LocalSession>(rows: T[], userId: string): T[] {
  return rows.filter((s) => s.userId === userId && !s.deletedAt)
}

export function useCashSessions(): LocalCashSession[] {
  const { user } = useAuth()
  return useLiveQuery(
    async () => {
      if (!user) return []
      const all = await db.sessions.where('userId').equals(user.id).toArray()
      return byUser(all, user.id)
        .filter((s): s is LocalCashSession => s.kind === 'cash')
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    },
    [user?.id]
  ) ?? []
}

export function useOpenCashSession(): LocalCashSession | undefined {
  const { user } = useAuth()
  return useLiveQuery(
    async () => {
      if (!user) return undefined
      const all = await db.sessions.where('userId').equals(user.id).toArray()
      return byUser(all, user.id).find(
        (s): s is LocalCashSession => s.kind === 'cash' && !s.endedAt
      )
    },
    [user?.id]
  )
}

/** Any in-progress session (cash or tournament). v1 allows only one at a time. */
export function useOpenSession(): LocalSession | undefined {
  const { user } = useAuth()
  return useLiveQuery(
    async () => {
      if (!user) return undefined
      const all = await db.sessions.where('userId').equals(user.id).toArray()
      return byUser(all, user.id).find((s) => !s.endedAt)
    },
    [user?.id]
  )
}

// ---------------------------------------------------------------------------
// Writes — Dexie is the source of truth. Every mutation bumps `updatedAt`,
// marks `_dirty`, and schedules a background push. Never awaits the network.
// ---------------------------------------------------------------------------

async function persist(session: LocalSession): Promise<void> {
  await db.sessions.put(session)
  scheduleSync()
}

async function mutateCash(
  sessionId: string,
  fn: (s: LocalCashSession) => LocalCashSession
): Promise<void> {
  const session = await db.sessions.get(sessionId)
  if (!session || session.kind !== 'cash') return
  const updated: LocalCashSession = {
    ...fn(session as LocalCashSession),
    updatedAt: now(),
    _dirty: true,
  }
  await persist(updated)
}

export async function startCashSession(
  userId: string,
  venueId: string,
  gameConfigId: string,
  initialBuyIn: number
): Promise<string> {
  await assertNoOpenSession(userId)
  const ts = now()
  const id = generateId()
  const session: LocalCashSession = {
    id,
    userId,
    kind: 'cash',
    venueId,
    gameConfigId,
    startedAt: ts,
    endedAt: undefined,
    buyIns: [{ id: generateId(), amount: initialBuyIn, occurredAt: ts }],
    expenses: [],
    createdAt: ts,
    updatedAt: ts,
    _dirty: true,
  }
  await persist(session)
  return id
}

export async function addBuyIn(sessionId: string, amount: number): Promise<void> {
  const buyIn: BuyIn = { id: generateId(), amount, occurredAt: now() }
  await mutateCash(sessionId, (s) => ({ ...s, buyIns: [...s.buyIns, buyIn] }))
}

export async function removeBuyIn(sessionId: string, index: number): Promise<void> {
  await mutateCash(sessionId, (s) => ({ ...s, buyIns: s.buyIns.filter((_, i) => i !== index) }))
}

export async function updateBuyIn(sessionId: string, index: number, amount: number): Promise<void> {
  await mutateCash(sessionId, (s) => ({
    ...s,
    buyIns: s.buyIns.map((b, i) => (i === index ? { ...b, amount } : b)),
  }))
}

export async function closeCashSession(
  sessionId: string,
  cashOut: number,
  notes?: string
): Promise<void> {
  await mutateCash(sessionId, (s) => ({
    ...s,
    cashOut,
    notes: notes || undefined,
    endedAt: s.endedAt ?? now(),
  }))
}

export async function updateSessionTimes(
  sessionId: string,
  startedAt: string,
  endedAt: string
): Promise<void> {
  const session = await db.sessions.get(sessionId)
  if (!session) return
  await persist({ ...session, startedAt, endedAt: endedAt || undefined, updatedAt: now(), _dirty: true })
}

// -- Expenses (shared by cash & tournament) ----------------------------------

export async function addExpense(
  sessionId: string,
  expense: Omit<SessionExpense, 'id'>
): Promise<void> {
  const session = await db.sessions.get(sessionId)
  if (!session) return
  const newExpense: SessionExpense = { ...expense, id: generateId() }
  await persist({
    ...session,
    expenses: [...session.expenses, newExpense],
    updatedAt: now(),
    _dirty: true,
  })
}

export async function updateExpenseAmount(
  sessionId: string,
  expenseId: string,
  amount: number
): Promise<void> {
  const session = await db.sessions.get(sessionId)
  if (!session) return
  await persist({
    ...session,
    expenses: session.expenses.map((e) => (e.id === expenseId ? { ...e, amount } : e)),
    updatedAt: now(),
    _dirty: true,
  })
}

export async function removeExpense(sessionId: string, expenseId: string): Promise<void> {
  const session = await db.sessions.get(sessionId)
  if (!session) return
  await persist({
    ...session,
    expenses: session.expenses.filter((e) => e.id !== expenseId),
    updatedAt: now(),
    _dirty: true,
  })
}

// ---------------------------------------------------------------------------
// Tournament writes (mirror the cash helpers). Entries are the tournament
// analogue of buy-ins: an `initial` entry plus optional reentry/rebuy/addon.
// ---------------------------------------------------------------------------

async function mutateTournament(
  sessionId: string,
  fn: (s: LocalTournamentSession) => LocalTournamentSession
): Promise<void> {
  const session = await db.sessions.get(sessionId)
  if (!session || session.kind !== 'tournament') return
  const updated: LocalTournamentSession = {
    ...fn(session as LocalTournamentSession),
    updatedAt: now(),
    _dirty: true,
  }
  await persist(updated)
}

export async function startTournamentSession(
  userId: string,
  venueId: string,
  gameConfigId: string,
  initialEntry: number,
  tournamentName?: string
): Promise<string> {
  await assertNoOpenSession(userId)
  const ts = now()
  const id = generateId()
  const session: LocalTournamentSession = {
    id,
    userId,
    kind: 'tournament',
    venueId,
    gameConfigId,
    startedAt: ts,
    endedAt: undefined,
    tournamentName: tournamentName || undefined,
    entries: [{ id: generateId(), type: 'initial', amount: initialEntry, occurredAt: ts }],
    expenses: [],
    createdAt: ts,
    updatedAt: ts,
    _dirty: true,
  }
  await persist(session)
  return id
}

export async function addEntry(
  sessionId: string,
  type: TournamentEntryType,
  amount: number
): Promise<void> {
  const entry: TournamentEntry = { id: generateId(), type, amount, occurredAt: now() }
  await mutateTournament(sessionId, (s) => ({ ...s, entries: [...s.entries, entry] }))
}

export async function removeEntry(sessionId: string, index: number): Promise<void> {
  await mutateTournament(sessionId, (s) => ({ ...s, entries: s.entries.filter((_, i) => i !== index) }))
}

export async function updateEntry(sessionId: string, index: number, amount: number): Promise<void> {
  await mutateTournament(sessionId, (s) => ({
    ...s,
    entries: s.entries.map((e, i) => (i === index ? { ...e, amount } : e)),
  }))
}

export async function closeTournament(
  sessionId: string,
  payoutAmount: number,
  place?: number,
  notes?: string
): Promise<void> {
  await mutateTournament(sessionId, (s) => ({
    ...s,
    payout: { amount: payoutAmount, place },
    notes: notes || undefined,
    endedAt: s.endedAt ?? now(),
  }))
}

export async function logCompletedTournament(input: {
  userId: string
  venueId: string
  gameConfigId: string
  buyIn: number
  payout: number
  place?: number
  startedAt: string
  endedAt: string
  tournamentName?: string
  notes?: string
}): Promise<string> {
  const ts = now()
  const id = generateId()
  const session: LocalTournamentSession = {
    id,
    userId: input.userId,
    kind: 'tournament',
    venueId: input.venueId,
    gameConfigId: input.gameConfigId,
    startedAt: input.startedAt,
    endedAt: input.endedAt,
    tournamentName: input.tournamentName || undefined,
    entries: [{ id: generateId(), type: 'initial', amount: input.buyIn, occurredAt: input.startedAt }],
    payout: { amount: input.payout, place: input.place },
    expenses: [],
    notes: input.notes || undefined,
    createdAt: ts,
    updatedAt: ts,
    _dirty: true,
  }
  await persist(session)
  return id
}

// -- Soft delete (spec §4.3) -------------------------------------------------

export async function softDeleteSession(sessionId: string): Promise<void> {
  const session = await db.sessions.get(sessionId)
  if (!session) return
  const ts = now()
  await persist({ ...session, deletedAt: ts, updatedAt: ts, _dirty: true })
}

// -- Backfill a completed cash session in one shot (Log Completed flow) ------

export async function logCompletedCashSession(input: {
  userId: string
  venueId: string
  gameConfigId: string
  buyIn: number
  cashOut: number
  startedAt: string
  endedAt: string
  notes?: string
}): Promise<string> {
  const ts = now()
  const id = generateId()
  const session: LocalCashSession = {
    id,
    userId: input.userId,
    kind: 'cash',
    venueId: input.venueId,
    gameConfigId: input.gameConfigId,
    startedAt: input.startedAt,
    endedAt: input.endedAt,
    buyIns: [{ id: generateId(), amount: input.buyIn, occurredAt: input.startedAt }],
    cashOut: input.cashOut,
    expenses: [],
    notes: input.notes || undefined,
    createdAt: ts,
    updatedAt: ts,
    _dirty: true,
  }
  await persist(session)
  return id
}

// Re-export for callers that import the type from here.
export type { CashSession }
