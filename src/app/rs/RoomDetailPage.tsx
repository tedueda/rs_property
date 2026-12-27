import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2, UserPlus } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { InfoRow } from '@/components/shared/Field'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { softDelete, useCanWrite, useMaster } from '@/lib/rs/data'
import { dateJa, roomMonthlyTotal, yen } from '@/lib/rs/format'
import { ROOM_STATUS_LABELS, TENANT_STATUS_LABELS } from '@/lib/rs/types'
import { RoomFormDialog } from './RoomFormDialog'
import { TenantFormDialog } from './TenantFormDialog'
import { RelatedCharges, RelatedDocuments, RelatedExpenses } from './Related'

export function RoomDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const writable = useCanWrite()
  const { master, loading, error, reload } = useMaster()
  const [tab, setTab] = useState('tenants')
  const [editOpen, setEditOpen] = useState(false)
  const [tenantOpen, setTenantOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  if (loading) return <PageLoading />
  if (error) return <PageError message={error} />
  const room = master.roomById.get(id)
  if (!room) return <PageError message="部屋が見つかりません" />
  const property = master.propertyById.get(room.property_id)
  const tenants = master.tenants.filter((t) => t.room_id === id).sort((a, b) => (a.status === b.status ? (b.move_in_date ?? '').localeCompare(a.move_in_date ?? '') : a.status === 'active' ? -1 : 1))

  return (
    <div className="space-y-6">
      <PageHeader title={`${property?.name ?? ''} ${room.room_number}`} description={property?.address || undefined} backTo={property ? `/properties/${property.id}` : '/rooms'}
        actions={writable && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setEditOpen(true)}><Pencil className="mr-2 h-4 w-4" />編集</Button>
            <Button variant="outline" className="text-destructive" onClick={() => setDeleteOpen(true)} disabled={tenants.length > 0} title={tenants.length > 0 ? '入居者がいる部屋は削除できません' : undefined}><Trash2 className="h-4 w-4" /></Button>
          </div>
        )} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">部屋情報</CardTitle></CardHeader>
          <CardContent>
            <dl>
              <InfoRow label="物件" value={property && <Link className="text-blue-700 hover:underline" to={`/properties/${property.id}`}>{property.name}</Link>} />
              <InfoRow label="状態" value={<StatusBadge statusMap={ROOM_STATUS_LABELS} status={room.status} />} />
              <InfoRow label="間取り / 面積" value={[room.room_type, room.area_sqm ? `${room.area_sqm}㎡` : null].filter(Boolean).join(' / ')} />
              <InfoRow label="賃料" value={yen(room.rent_amount)} />
              <InfoRow label="共益費" value={yen(room.management_fee)} />
              <InfoRow label="水道代" value={yen(room.water_fee)} />
              <InfoRow label="駐車場" value={yen(room.parking_fee)} />
              <InfoRow label="その他" value={yen(room.other_fee)} />
              <InfoRow label="月額合計" value={<span className="font-bold">{yen(roomMonthlyTotal(room))}</span>} />
              <InfoRow label="メモ" value={room.notes} />
            </dl>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardContent className="p-4">
            <Tabs value={tab} onValueChange={setTab}>
              <TabsList>
                <TabsTrigger value="tenants">入居者</TabsTrigger>
                <TabsTrigger value="charges">家賃</TabsTrigger>
                <TabsTrigger value="documents">書類</TabsTrigger>
                <TabsTrigger value="expenses">費用</TabsTrigger>
              </TabsList>
              <TabsContent value="tenants" className="mt-4 space-y-3">
                {writable && <div className="flex justify-end"><Button size="sm" onClick={() => setTenantOpen(true)}><UserPlus className="mr-1 h-4 w-4" />入居者を追加</Button></div>}
                {tenants.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">入居者の登録はありません</p> : tenants.map((t) => (
                  <button key={t.id} type="button" onClick={() => navigate(`/tenants/${t.id}`)} className="flex w-full items-center justify-between rounded-md border p-3 text-left hover:bg-blue-50/60">
                    <div>
                      <div className="font-medium">{t.full_name} <StatusBadge statusMap={TENANT_STATUS_LABELS} status={t.status} /></div>
                      <div className="text-xs text-muted-foreground">入居 {dateJa(t.move_in_date)}{t.move_out_date ? ` ／ 退去 ${dateJa(t.move_out_date)}` : ''}{t.guarantee_company ? ` ／ 保証会社 ${t.guarantee_company}` : ''}</div>
                    </div>
                    <span className="text-sm text-muted-foreground">{t.phone}</span>
                  </button>
                ))}
              </TabsContent>
              <TabsContent value="charges" className="mt-4"><RelatedCharges master={master} filter={{ room_id: id }} /></TabsContent>
              <TabsContent value="documents" className="mt-4"><RelatedDocuments master={master} filter={{ property_id: room.property_id, room_id: id }} /></TabsContent>
              <TabsContent value="expenses" className="mt-4"><RelatedExpenses master={master} filter={{ property_id: room.property_id, room_id: id }} /></TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
      <RoomFormDialog open={editOpen} onOpenChange={setEditOpen} room={room} properties={master.properties} onSaved={reload} />
      <TenantFormDialog open={tenantOpen} onOpenChange={setTenantOpen} tenant={null} master={master} defaultRoomId={id} onSaved={reload} />
      <ConfirmDialog open={deleteOpen} onOpenChange={setDeleteOpen} title="部屋を削除" description={`「${room.room_number}」を削除しますか？`} variant="destructive" confirmLabel="削除"
        onConfirm={async () => { await softDelete('rooms', id); navigate(property ? `/properties/${property.id}` : '/rooms') }} />
    </div>
  )
}
