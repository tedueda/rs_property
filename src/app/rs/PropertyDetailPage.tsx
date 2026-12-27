import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { InfoRow } from '@/components/shared/Field'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { softDelete, useCanWrite, useMaster } from '@/lib/rs/data'
import { roomMonthlyTotal, yen } from '@/lib/rs/format'
import { ROOM_STATUS_LABELS, type RsRoom } from '@/lib/rs/types'
import { PropertyFormDialog } from './PropertyFormDialog'
import { RoomFormDialog } from './RoomFormDialog'
import { RelatedCharges, RelatedDocuments, RelatedExpenses } from './Related'

export function PropertyDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const writable = useCanWrite()
  const { master, loading, error, reload } = useMaster()
  const [tab, setTab] = useState('rooms')
  const [editOpen, setEditOpen] = useState(false)
  const [roomOpen, setRoomOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  const property = master.propertyById.get(id)
  const rooms = useMemo(() => master.rooms.filter((r) => r.property_id === id), [master, id])

  if (loading) return <PageLoading />
  if (error) return <PageError message={error} />
  if (!property) return <PageError message="物件が見つかりません" />

  const occupied = rooms.filter((r) => master.activeTenantByRoom.has(r.id))
  const monthly = occupied.reduce((s, r) => s + roomMonthlyTotal(r), 0)

  const columns: Column<RsRoom>[] = [
    { key: 'no', label: '部屋', sortValue: (r) => r.room_number, render: (r) => <span className="font-medium text-blue-700">{r.room_number}</span> },
    { key: 'tenant', label: '入居者', sortValue: (r) => master.activeTenantByRoom.get(r.id)?.full_name, render: (r) => master.activeTenantByRoom.get(r.id)?.full_name ?? <span className="text-muted-foreground">—</span> },
    { key: 'status', label: '状態', sortValue: (r) => r.status, render: (r) => <StatusBadge statusMap={ROOM_STATUS_LABELS} status={r.status} /> },
    { key: 'rent', label: '賃料', align: 'right', sortValue: (r) => Number(r.rent_amount || 0), render: (r) => yen(r.rent_amount) },
    { key: 'total', label: '月額合計', align: 'right', sortValue: (r) => roomMonthlyTotal(r), render: (r) => <span className="font-medium tabular-nums">{yen(roomMonthlyTotal(r))}</span> },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title={property.name} description={property.address || undefined} backTo="/properties"
        actions={writable && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setEditOpen(true)}><Pencil className="mr-2 h-4 w-4" />編集</Button>
            <Button variant="outline" className="text-destructive" onClick={() => setDeleteOpen(true)} disabled={rooms.length > 0} title={rooms.length > 0 ? '部屋がある物件は削除できません' : undefined}><Trash2 className="h-4 w-4" /></Button>
          </div>
        )} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">物件情報</CardTitle></CardHeader>
          <CardContent>
            <dl>
              <InfoRow label="種別" value={property.property_type} />
              <InfoRow label="部屋数" value={`${rooms.length}室（入居 ${occupied.length} / 空室 ${rooms.length - occupied.length}）`} />
              <InfoRow label="入居率" value={rooms.length ? `${Math.round((occupied.length / rooms.length) * 100)}%` : '—'} />
              <InfoRow label="月額賃料合計" value={yen(monthly)} />
              <InfoRow label="メモ" value={property.notes} />
            </dl>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardContent className="p-4">
            <Tabs value={tab} onValueChange={setTab}>
              <TabsList>
                <TabsTrigger value="rooms">部屋・入居者</TabsTrigger>
                <TabsTrigger value="charges">家賃</TabsTrigger>
                <TabsTrigger value="documents">書類</TabsTrigger>
                <TabsTrigger value="expenses">費用</TabsTrigger>
              </TabsList>
              <TabsContent value="rooms" className="mt-4 space-y-3">
                {writable && <div className="flex justify-end"><Button size="sm" onClick={() => setRoomOpen(true)}><Plus className="mr-1 h-4 w-4" />部屋を追加</Button></div>}
                <DataTable rows={rooms} columns={columns} rowKey={(r) => r.id} initialSort={{ key: 'no', dir: 'asc' }} onRowClick={(r) => navigate(`/rooms/${r.id}`)} emptyMessage="部屋が登録されていません" />
              </TabsContent>
              <TabsContent value="charges" className="mt-4"><RelatedCharges master={master} filter={{ property_id: id }} /></TabsContent>
              <TabsContent value="documents" className="mt-4"><RelatedDocuments master={master} filter={{ property_id: id }} /></TabsContent>
              <TabsContent value="expenses" className="mt-4"><RelatedExpenses master={master} filter={{ property_id: id }} /></TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
      <PropertyFormDialog open={editOpen} onOpenChange={setEditOpen} property={property} onSaved={reload} />
      <RoomFormDialog open={roomOpen} onOpenChange={setRoomOpen} room={null} properties={master.properties} defaultPropertyId={id} onSaved={reload} />
      <ConfirmDialog open={deleteOpen} onOpenChange={setDeleteOpen} title="物件を削除" description={`「${property.name}」を削除しますか？`} variant="destructive" confirmLabel="削除"
        onConfirm={async () => { await softDelete('properties', id); navigate('/properties') }} />
    </div>
  )
}
