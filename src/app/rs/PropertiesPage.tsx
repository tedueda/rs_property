import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Building2, DoorOpen, Users, Plus } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { SearchBox } from '@/components/shared/SearchBox'
import { StatCard } from '@/components/shared/StatCard'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { useCanWrite, useMaster } from '@/lib/rs/data'
import { includesText, roomMonthlyTotal, yen } from '@/lib/rs/format'
import type { RsProperty } from '@/lib/rs/types'
import { PropertyFormDialog } from './PropertyFormDialog'

interface PropertyRow extends RsProperty {
  roomCount: number
  occupied: number
  monthly: number
  tenantNames: string[]
}

export function PropertiesPage() {
  const navigate = useNavigate()
  const writable = useCanWrite()
  const { master, loading, error, reload } = useMaster()
  const [query, setQuery] = useState('')
  const [formOpen, setFormOpen] = useState(false)

  const rows = useMemo<PropertyRow[]>(() => master.properties.map((p) => {
    const rooms = master.rooms.filter((r) => r.property_id === p.id)
    const tenants = rooms.map((r) => master.activeTenantByRoom.get(r.id)).filter((t): t is NonNullable<typeof t> => !!t)
    return {
      ...p,
      roomCount: rooms.length,
      occupied: tenants.length,
      monthly: rooms.filter((r) => master.activeTenantByRoom.has(r.id)).reduce((s, r) => s + roomMonthlyTotal(r), 0),
      tenantNames: tenants.map((t) => t.full_name),
    }
  }), [master])

  const filtered = rows.filter((r) => includesText([r.name, r.address, r.property_type, ...r.tenantNames], query))
  const totalRooms = rows.reduce((s, r) => s + r.roomCount, 0)
  const totalOccupied = rows.reduce((s, r) => s + r.occupied, 0)

  const columns: Column<PropertyRow>[] = [
    { key: 'name', label: '物件名', sortValue: (r) => r.name, render: (r) => <span className="font-medium text-blue-700">{r.name}</span> },
    { key: 'address', label: '住所', sortValue: (r) => r.address, render: (r) => <span className="text-muted-foreground">{r.address || '—'}</span> },
    { key: 'type', label: '種別', sortValue: (r) => r.property_type, render: (r) => r.property_type || '—' },
    { key: 'rooms', label: '部屋数', align: 'right', sortValue: (r) => r.roomCount, render: (r) => r.roomCount },
    { key: 'occ', label: '入居 / 空室', align: 'right', sortValue: (r) => r.occupied, render: (r) => <span>{r.occupied} / <span className={r.roomCount - r.occupied > 0 ? 'text-green-700' : ''}>{r.roomCount - r.occupied}</span></span> },
    { key: 'rate', label: '入居率', align: 'right', sortValue: (r) => (r.roomCount ? r.occupied / r.roomCount : -1), render: (r) => (r.roomCount ? `${Math.round((r.occupied / r.roomCount) * 100)}%` : '—') },
    { key: 'monthly', label: '月額賃料合計', align: 'right', sortValue: (r) => r.monthly, render: (r) => <span className="tabular-nums">{yen(r.monthly)}</span> },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="物件管理" description="物件をクリックすると部屋・入居者・家賃・書類・費用をまとめて確認できます"
        actions={writable && <Button onClick={() => setFormOpen(true)}><Plus className="mr-2 h-4 w-4" />物件を追加</Button>} />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="物件数" value={rows.length} icon={<Building2 className="h-4 w-4" />} />
        <StatCard label="部屋数（入居 / 空室）" value={`${totalOccupied} / ${totalRooms - totalOccupied}`} icon={<DoorOpen className="h-4 w-4" />} sub={totalRooms ? `入居率 ${Math.round((totalOccupied / totalRooms) * 100)}%` : undefined} />
        <StatCard label="入居者数" value={master.tenants.filter((t) => t.status === 'active').length} icon={<Users className="h-4 w-4" />} />
      </div>
      <Card>
        <CardContent className="space-y-4 p-4">
          <SearchBox value={query} onChange={setQuery} placeholder="物件名・住所・入居者名で検索" />
          {loading ? <PageLoading /> : error ? <PageError message={error} /> : (
            <DataTable rows={filtered} columns={columns} rowKey={(r) => r.id} initialSort={{ key: 'name', dir: 'asc' }} onRowClick={(r) => navigate(`/properties/${r.id}`)} emptyMessage="該当する物件がありません" />
          )}
        </CardContent>
      </Card>
      <PropertyFormDialog open={formOpen} onOpenChange={setFormOpen} property={null} onSaved={reload} />
    </div>
  )
}
