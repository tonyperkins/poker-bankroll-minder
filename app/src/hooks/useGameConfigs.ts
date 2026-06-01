import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import { deriveGameLabel } from '@/types'
import type { GameConfig } from '@/types'

export function useGameConfigs() {
  const { user } = useAuth()
  return useLiveQuery(
    () => user ? db.gameConfigs.where('userId').equals(user.id).filter(g => !g.isArchived).toArray() : [],
    [user?.id]
  ) ?? []
}

export function useGameConfigLabel(config: GameConfig): string {
  return deriveGameLabel(config)
}

export async function saveGameConfig(data: Omit<GameConfig, 'createdAt' | 'updatedAt'>) {
  const now = new Date().toISOString()
  const record = { ...data, createdAt: now, updatedAt: now, _syncStatus: 'pending' as const }
  await db.gameConfigs.put(record)

  const { error } = await supabase.from('game_configs').upsert({
    id: data.id,
    user_id: data.userId,
    name: data.name ?? null,
    game_family: data.gameFamily,
    betting_structure: data.bettingStructure,
    stakes: data.stakes,
    is_archived: data.isArchived,
    created_at: now,
    updated_at: now,
  })
  if (!error) await db.gameConfigs.update(data.id, { _syncStatus: 'synced' } as any)
}

export async function archiveGameConfig(id: string) {
  await db.gameConfigs.update(id, { isArchived: true, _syncStatus: 'pending' } as any)
  await supabase.from('game_configs').update({ is_archived: true }).eq('id', id)
}
