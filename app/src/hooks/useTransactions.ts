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

export async function saveTransaction(data: Omit<FinancialTransaction, 'createdAt' | 'updatedAt'>) {
  const existing = await db.financialTransactions.get(data.id)
  const ts = now()
  await db.financialTransactions.put({
    ...data,
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
    _dirty: true,
  })
  scheduleSync()
}

export async function softDeleteTransaction(id: string) {
  await db.financialTransactions.where('id').equals(id).modify(t => {
    t.deletedAt = now()
    t.updatedAt = now()
    t._dirty = true
  })
  scheduleSync()
}
