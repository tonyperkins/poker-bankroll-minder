import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { scheduleSync } from '@/lib/sync'
import { useAuth } from '@/lib/auth'
import { deriveGameLabel } from '@/types'
import type { GameConfig } from '@/types'

function now() { return new Date().toISOString() }

export function useGameConfigs() {
  const { user } = useAuth()
  return useLiveQuery(
    async () => {
      if (!user) return []
      const all = await db.gameConfigs.where('userId').equals(user.id).toArray()
      return all.filter(g => !g.isArchived && !g.deletedAt)
    },
    [user?.id]
  ) ?? []
}

// Includes archived configs (excludes soft-deleted) — used for labeling
// historical sessions whose config may since have been archived.
export function useAllGameConfigs() {
  const { user } = useAuth()
  return useLiveQuery(
    async () => {
      if (!user) return []
      const all = await db.gameConfigs.where('userId').equals(user.id).toArray()
      return all.filter(g => !g.deletedAt)
    },
    [user?.id]
  ) ?? []
}

export function useGameConfigLabel(config: GameConfig): string {
  return deriveGameLabel(config)
}

export async function saveGameConfig(data: Omit<GameConfig, 'createdAt' | 'updatedAt'>) {
  const existing = await db.gameConfigs.get(data.id)
  const ts = now()
  await db.gameConfigs.put({
    ...data,
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
    _dirty: true,
  })
  scheduleSync()
}

export async function archiveGameConfig(id: string) {
  await db.gameConfigs.where('id').equals(id).modify(g => {
    g.isArchived = true
    g.updatedAt = now()
    g._dirty = true
  })
  scheduleSync()
}
