import { useCallback, useEffect, useState } from 'react'
import { supabase, isDemoMode } from '@/lib/supabase/client'
import { useAuth } from '@/hooks/useAuth'
import { DEFAULT_COMPANY_ID, type RsProperty, type RsRoom, type RsTenant } from './types'

export function useCompanyId(): string {
  const { user } = useAuth()
  return user?.company_id || DEFAULT_COMPANY_ID
}

export function canWrite(role: string | undefined): boolean {
  return role !== 'viewer'
}

export function useCanWrite(): boolean {
  const { user } = useAuth()
  return canWrite(user?.role)
}

export async function selectAll<T>(table: string, order = 'created_at', ascending = true): Promise<T[]> {
  if (isDemoMode) return []
  const { data, error } = await supabase.from(table).select('*').is('deleted_at', null).order(order, { ascending })
  if (error) throw new Error(error.message)
  return (data || []) as T[]
}

export async function softDelete(table: string, id: string) {
  const { error } = await supabase.from(table).update({ deleted_at: new Date().toISOString() }).eq('id', id)
  if (error) throw new Error(error.message)
}

export async function saveRow<T extends object>(table: string, id: string | null, values: T) {
  const payload = { ...values, updated_at: new Date().toISOString() }
  const { data, error } = id
    ? await supabase.from(table).update(payload).eq('id', id).select().single()
    : await supabase.from(table).insert(payload).select().single()
  if (error) throw new Error(error.message)
  return data
}

export interface Master {
  properties: RsProperty[]
  rooms: RsRoom[]
  tenants: RsTenant[]
  propertyById: Map<string, RsProperty>
  roomById: Map<string, RsRoom>
  tenantById: Map<string, RsTenant>
  activeTenantByRoom: Map<string, RsTenant>
}

export function buildMaster(properties: RsProperty[], rooms: RsRoom[], tenants: RsTenant[]): Master {
  const activeTenantByRoom = new Map<string, RsTenant>()
  for (const t of tenants) if (t.status === 'active' && t.room_id && !activeTenantByRoom.has(t.room_id)) activeTenantByRoom.set(t.room_id, t)
  return {
    properties, rooms, tenants,
    propertyById: new Map(properties.map((p) => [p.id, p])),
    roomById: new Map(rooms.map((r) => [r.id, r])),
    tenantById: new Map(tenants.map((t) => [t.id, t])),
    activeTenantByRoom,
  }
}

export function useMaster() {
  const [master, setMaster] = useState<Master>(() => buildMaster([], [], []))
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      const [p, r, t] = await Promise.all([
        selectAll<RsProperty>('properties', 'name'),
        selectAll<RsRoom>('rooms', 'room_number'),
        selectAll<RsTenant>('tenants', 'full_name'),
      ])
      setMaster(buildMaster(p, r, t))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void reload() }, [reload])
  return { master, loading, error, reload }
}

export function roomLabel(master: Master, roomId: string | null | undefined): string {
  if (!roomId) return '—'
  const room = master.roomById.get(roomId)
  if (!room) return '—'
  const prop = master.propertyById.get(room.property_id)
  return `${prop?.name ?? ''} ${room.room_number}`.trim()
}
