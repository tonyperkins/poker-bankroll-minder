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

function validateSession(session: LocalSession) {
  if (!session.venueId || !session.gameConfigId) throw new Error('Select a venue and game.')
  if (session.kind === 'tournament' && session.payout?.place != null &&
      (!Number.isSafeInteger(session.payout.place) || session.payout.place < 1)) {
    throw new Error('Enter a positive finishing place.')
  }
  const cash = session.kind === 'cash'
  const investments = cash ? session.buyIns : session.entries
  const result = cash ? session.cashOut : session.payout?.amount
  if (!investments.length || (!cash && !session.entries.some(e => e.type === 'initial'))) {
    throw new Error('Keep at least one buy-in or initial tournament entry.')
  }
  if ([...investments, ...session.expenses].some(e => !Number.isSafeInteger(e.amount) || e.amount <= 0)) {
    throw new Error('Buy-ins, entries and expenses must be positive amounts.')
  }
  if (!Number.isFinite(Date.parse(session.startedAt)) ||
      (session.endedAt != null && !(Date.parse(session.endedAt) >= Date.parse(session.startedAt)))) {
    throw new Error('End time cannot be before start time.')
  }
  if (session.endedAt && (result == null || !Number.isSafeInteger(result) || result < 0)) {
    throw new Error('Enter a non-negative cash-out or payout.')
  }
}

async function persist(session: LocalSession): Promise<void> {
  validateSession(session)
  await db.transaction('rw', db.sessions, async () => {
    if (!session.endedAt) await assertNoOpenSession(session.userId)
    await db.sessions.add(session)
  })
  scheduleSync()
}

async function mutateSession(id: string, change: (current: LocalSession) => LocalSession) {
  await db.transaction('rw', db.sessions, async () => {
    const current = await db.sessions.get(id)
    if (!current || current.deletedAt) throw new Error('This session is no longer available.')
    const next = change(current)
    if (!next.deletedAt) validateSession(next)
    // Two writes within one clock tick must not share a sync acknowledgement.
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(current.updatedAt) + 1)).toISOString()
    await db.sessions.put({ ...next, updatedAt, _dirty: true })
  })
  scheduleSync()
}

export function saveSessionDraft(draft: LocalSession) {
  return mutateSession(draft.id, current => {
    if (current.userId !== draft.userId || current.kind !== draft.kind ||
        Date.parse(current.updatedAt) !== Date.parse(draft.updatedAt)) {
      throw new Error('This session changed. Close and reopen it before editing again.')
    }
    if (!draft.endedAt) throw new Error('Enter an end time.')
    return draft
  })
}

async function mutateCash(
  sessionId: string,
  fn: (s: LocalCashSession) => LocalCashSession
): Promise<void> {
  await mutateSession(sessionId, session => {
    if (session.kind !== 'cash') throw new Error('Expected a cash session.')
    return fn(session)
  })
}

export async function startCashSession(
  userId: string,
  venueId: string,
  gameConfigId: string,
  initialBuyIn: number
): Promise<string> {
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
    notes: notes || s.notes,
    endedAt: s.endedAt ?? now(),
  }))
}

// -- Expenses (shared by cash & tournament) ----------------------------------

export async function addExpense(
  sessionId: string,
  expense: Omit<SessionExpense, 'id'>
): Promise<void> {
  const newExpense: SessionExpense = { ...expense, id: generateId() }
  await mutateSession(sessionId, session => ({
    ...session,
    expenses: [...session.expenses, newExpense],
  }))
}

export function addLiveTip(sessionId: string, amount: number) {
  const tip: SessionExpense = { id: generateId(), type: 'tips', amount }
  return mutateSession(sessionId, session => {
    if (session.endedAt) throw new Error('This session has ended.')
    return { ...session, expenses: [...session.expenses, tip] }
  })
}

export function removeExpense(sessionId: string, expenseId: string, undoLastTip = false) {
  return mutateSession(sessionId, session => {
    if (session.endedAt) throw new Error('This session has ended.')
    if (undoLastTip) {
      const tips = session.expenses.filter(expense => expense.type === 'tips')
      if (tips[tips.length - 1]?.id !== expenseId) throw new Error('Tips changed. Check the latest tip before undoing.')
    }
    const expenses = session.expenses.filter(expense => expense.id !== expenseId)
    if (expenses.length === session.expenses.length) throw new Error('This expense has already been removed.')
    return { ...session, expenses }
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
  await mutateSession(sessionId, session => {
    if (session.kind !== 'tournament') throw new Error('Expected a tournament.')
    return fn(session)
  })
}

export async function startTournamentSession(
  userId: string,
  venueId: string,
  gameConfigId: string,
  initialEntry: number,
  tournamentName?: string
): Promise<string> {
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
    notes: notes || s.notes,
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

export async function softDeleteSession(sessionId: string, expectedVersion?: string): Promise<void> {
  await mutateSession(sessionId, session => {
    if (expectedVersion && Date.parse(expectedVersion) !== Date.parse(session.updatedAt)) {
      throw new Error('This session changed. Reopen it before deleting.')
    }
    return { ...session, deletedAt: now() }
  })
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
