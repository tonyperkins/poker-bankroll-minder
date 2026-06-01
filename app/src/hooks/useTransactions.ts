import { db } from '@/lib/db'
import { useLiveQuery } from 'dexie-react-hooks'
import { useAuth } from '@/lib/auth'

export function useTransactions() {
  const { user } = useAuth()
  return useLiveQuery(
    () => user 
      ? db.financialTransactions.where('userId').equals(user.id).reverse().sortBy('occurredAt')
      : [],
    [user?.id]
  ) ?? []
}
