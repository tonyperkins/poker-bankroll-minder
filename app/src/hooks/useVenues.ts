import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { scheduleSync } from '@/lib/sync'
import { useAuth } from '@/lib/auth'
import type { Venue, VenueGroup } from '@/types'

function now() { return new Date().toISOString() }

export function useVenueGroups() {
  const { user } = useAuth()
  return useLiveQuery(
    async () => {
      if (!user) return []
      const all = await db.venueGroups.where('userId').equals(user.id).toArray()
      return all.filter(v => !v.isArchived && !v.deletedAt).sort((a, b) => a.name.localeCompare(b.name))
    },
    [user?.id]
  ) ?? []
}

export function useVenues() {
  const { user } = useAuth()
  return useLiveQuery(
    async () => {
      if (!user) return []
      const all = await db.venues.where('userId').equals(user.id).toArray()
      return all.filter(v => !v.isArchived && !v.deletedAt).sort((a, b) => a.name.localeCompare(b.name))
    },
    [user?.id]
  ) ?? []
}

export function useAllVenues() {
  const { user } = useAuth()
  return useLiveQuery(
    async () => {
      if (!user) return []
      const all = await db.venues.where('userId').equals(user.id).toArray()
      return all.filter(v => !v.deletedAt).sort((a, b) => a.name.localeCompare(b.name))
    },
    [user?.id]
  ) ?? []
}

export async function saveVenueGroup(data: Omit<VenueGroup, 'createdAt' | 'updatedAt'>) {
  const existing = await db.venueGroups.get(data.id)
  const ts = now()
  await db.venueGroups.put({
    ...data,
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
    _dirty: true,
  })
  scheduleSync()
}

export async function saveVenue(data: Omit<Venue, 'createdAt' | 'updatedAt'>) {
  const existing = await db.venues.get(data.id)
  const ts = now()
  await db.venues.put({
    ...data,
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
    _dirty: true,
  })
  scheduleSync()
}

export async function archiveVenue(id: string) {
  await db.venues.where('id').equals(id).modify(v => {
    v.isArchived = true
    v.updatedAt = now()
    v._dirty = true
  })
  scheduleSync()
}

export async function archiveVenueGroup(id: string) {
  await db.venueGroups.where('id').equals(id).modify(g => {
    g.isArchived = true
    g.updatedAt = now()
    g._dirty = true
  })
  scheduleSync()
}
