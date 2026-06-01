import { db } from '@/lib/db'
import { useLiveQuery } from 'dexie-react-hooks'
import { useAuth } from '@/lib/auth'

export function useTournamentSessions() {
  const { user } = useAuth()
  return useLiveQuery(
    () => user 
      ? db.tournamentSessions.where('userId').equals(user.id).reverse().sortBy('startedAt') 
      : [],
    [user?.id]
  ) ?? []
}
