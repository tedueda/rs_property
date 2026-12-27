import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { SearchBox } from '@/components/shared/SearchBox'
import { NativeSelect } from '@/components/shared/Field'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { useCanWrite, useMaster } from '@/lib/rs/data'
import { includesText, roomMonthlyTotal, yen } from '@/lib/rs/format'
import { ROOM_STATUS_LABELS, type RsRoom } from '@/lib/rs/types'
import { RoomFormDialog } from './RoomFormDialog'

export function RoomsPage() {
  const navigate = useNavigate()
  const writable = useCanWrite()
  const { master, loading, error, reload } = useMaster()
  const [query, setQuery] = useState('')
  const [propertyId, setPropertyId] = useState('')
  const [status, setStatus] = useState('')
  const [formOpen, setFormOpen] = useState(false)

  const filtered = useMemo(() => master.rooms.filter((r) => {
    if (propertyId && r.property_id !== propertyId) return false
    if (status && r.status !== status) return false
    const tenant = master.activeTenantByRoom.get(r.id)
    return includesText([master.propertyById.get(r.property_id)?.name, r.room_number, tenant?.full_name, tenant?.full_name_kana], query)
  }), [master, query, propertyId, status])

  const columns: Column<RsRoom>[] = [
    { key: 'property', label: '物件', sortValue: (r) => `${master.propertyById.get(r.property_id)?.name ?? ''} ${r.room_number.padStart(6, '0')}`, render: (r) => master.propertyById.get(r.property_id)?.name ?? '—' },
    { key: 'no', label: '部屋', sortValue: (r) => r.room_number, render: (r) => <span className="font-medium text-blue-700">{r.room_number}</span> },
    { key: 'tenant', label: '入居者', sortValue: (r) => master.activeTenantByRoom.get(r.id)?.full_name, render: (r) => master.activeTenantByRoom.get(r.id)?.full_name ?? <span className="text-muted-foreground">—</span> },
    { key: 'status', label: '状態', sortValue: (r) => r.status, render: (r) => <StatusBadge statusMap={ROOM_STATUS_LABELS} status={r.status} /> },
    { key: 'type', label: '間取り', sortValue: (r) => r.room_type, render: (r) => r.room_type || '—' },
    { key: 'rent', label: '賃料', align: 'right', sortValue: (r) => Number(r.rent_amount || 0), render: (r) => yen(r.rent_amount) },
    { key: 'total', label: '月額合計', align: 'right', sortValue: (r) => roomMonthlyTotal(r), render: (r) => <span className="font-medium tabular-nums">{yen(roomMonthlyTotal(r))}</span> },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="部屋管理" description="部屋をクリックすると入居者・家賃・書類・費用を確認できます"
        actions={writable && <Button onClick={() => setFormOpen(true)}><Plus className="mr-2 h-4 w-4" />部屋を追加</Button>} />
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <SearchBox value={query} onChange={setQuery} placeholder="物件名・部屋番号・入居者名で検索" />
            <NativeSelect value={propertyId} onChange={setPropertyId} className="sm:w-56">
              <option value="">すべての物件</option>
              {master.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
            <NativeSelect value={status} onChange={setStatus} className="sm:w-40">
              <option value="">すべての状態</option>
              {Object.entries(ROOM_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </NativeSelect>
          </div>
          <p className="text-sm text-muted-foreground">{filtered.length}件</p>
          {loading ? <PageLoading /> : error ? <PageError message={error} /> : (
            <DataTable rows={filtered} columns={columns} rowKey={(r) => r.id} initialSort={{ key: 'property', dir: 'asc' }} onRowClick={(r) => navigate(`/rooms/${r.id}`)} emptyMessage="該当する部屋がありません" />
          )}
        </CardContent>
      </Card>
      <RoomFormDialog open={formOpen} onOpenChange={setFormOpen} room={null} properties={master.properties} defaultPropertyId={propertyId || undefined} onSaved={reload} />
    </div>
  )
}
