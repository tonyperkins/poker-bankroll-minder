import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/lib/auth'
import type { Venue, VenueGroup } from '@/types'

export function useVenueGroups() {
  const { user } = useAuth()
  return useLiveQuery(
    () => user ? db.venueGroups.where('userId').equals(user.id).filter(v => !v.isArchived).sortBy('name') : [],
    [user?.id]
  ) ?? []
}

export function useVenues() {
  const { user } = useAuth()
  return useLiveQuery(
    () => user ? db.venues.where('userId').equals(user.id).filter(v => !v.isArchived).sortBy('name') : [],
    [user?.id]
  ) ?? []
}

export function useAllVenues() {
  const { user } = useAuth()
  return useLiveQuery(
    () => user ? db.venues.where('userId').equals(user.id).sortBy('name') : [],
    [user?.id]
  ) ?? []
}

export async function saveVenueGroup(data: Omit<VenueGroup, 'createdAt' | 'updatedAt'>) {
  const now = new Date().toISOString()
  const record = { ...data, createdAt: now, updatedAt: now, _syncStatus: 'pending' as const }
  await db.venueGroups.put(record)

  const { error } = await supabase.from('venue_groups').upsert({
    id: data.id,
    user_id: data.userId,
    name: data.name,
    notes: data.notes,
    is_archived: data.isArchived,
    created_at: now,
    updated_at: now,
  })
  if (!error) await db.venueGroups.update(data.id, { _syncStatus: 'synced' } as any)
}

export async function saveVenue(data: Omit<Venue, 'createdAt' | 'updatedAt'>) {
  const now = new Date().toISOString()
  const record = { ...data, createdAt: now, updatedAt: now, _syncStatus: 'pending' as const }
  await db.venues.put(record)

  const { error } = await supabase.from('venues').upsert({
    id: data.id,
    user_id: data.userId,
    venue_group_id: data.venueGroupId ?? null,
    name: data.name,
    address: data.address ?? null,
    phone: data.phone ?? null,
    currency: data.currency,
    current_hourly_rate: data.currentHourlyRate ?? null,
    notes: data.notes ?? null,
    is_archived: data.isArchived,
    created_at: now,
    updated_at: now,
  })
  if (!error) await db.venues.update(data.id, { _syncStatus: 'synced' } as any)
}

export async function archiveVenue(id: string) {
  await db.venues.update(id, { isArchived: true, _syncStatus: 'pending' } as any)
  await supabase.from('venues').update({ is_archived: true }).eq('id', id)
}

export async function archiveVenueGroup(id: string) {
  await db.venueGroups.update(id, { isArchived: true, _syncStatus: 'pending' } as any)
  await supabase.from('venue_groups').update({ is_archived: true }).eq('id', id)
}
