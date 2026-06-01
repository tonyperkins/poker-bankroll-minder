import { useLiveQuery } from 'dexie-react-hooks'
import { db, type LocalTournamentSession } from '@/lib/db'
import { useAuth } from '@/lib/auth'

export function useTournamentSessions(): LocalTournamentSession[] {
  const { user } = useAuth()
  return useLiveQuery(
    async () => {
      if (!user) return []
      const all = await db.sessions.where('userId').equals(user.id).toArray()
      return all
        .filter((s): s is LocalTournamentSession => s.kind === 'tournament' && !s.deletedAt)
        .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
    },
    [user?.id]
  ) ?? []
}
