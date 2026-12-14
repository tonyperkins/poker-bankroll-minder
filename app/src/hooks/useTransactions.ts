import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { scheduleSync } from '@/lib/sync'
import { useAuth } from '@/lib/auth'
import type { FinancialTransaction } from '@/types'

function now() { return new Date().toISOString() }

export function useTransactions() {
  const { user } = useAuth()
  return useLiveQuery(
    async () => {
      if (!user) return []
      const all = await db.financialTransactions.where('userId').equals(user.id).toArray()
      return all.filter(t => !t.deletedAt).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    },
    [user?.id]
  ) ?? []
}

export async function saveTransaction(data: Omit<FinancialTransaction, 'createdAt' | 'updatedAt'>, expectedVersion?: string) {
  if (!Number.isSafeInteger(data.amount) || data.amount <= 0) throw new Error('Enter a positive fee.')
  await db.transaction('rw', db.financialTransactions, async () => {
    const existing = await db.financialTransactions.get(data.id)
    if (existing?.deletedAt || (existing && existing.userId !== data.userId) ||
        (expectedVersion && (!existing || Date.parse(existing.updatedAt) !== Date.parse(expectedVersion)))) {
      throw new Error('This fee changed. Reopen it before editing.')
    }
    const updatedAt = existing
      ? new Date(Math.max(Date.now(), Date.parse(existing.updatedAt) + 1)).toISOString()
      : now()
    await db.financialTransactions.put({
      ...data,
      createdAt: existing?.createdAt ?? updatedAt,
      updatedAt,
      _dirty: true,
    })
  })
  scheduleSync()
}

export async function softDeleteTransaction(transaction: FinancialTransaction) {
  await db.transaction('rw', db.financialTransactions, async () => {
    const current = await db.financialTransactions.get(transaction.id)
    if (!current || current.deletedAt || current.userId !== transaction.userId ||
        Date.parse(current.updatedAt) !== Date.parse(transaction.updatedAt)) {
      throw new Error('This fee changed. Reopen it before deleting.')
    }
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(current.updatedAt) + 1)).toISOString()
    await db.financialTransactions.update(current.id, { deletedAt: updatedAt, updatedAt, _dirty: true })
  })
  scheduleSync()
}
