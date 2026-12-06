import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Pencil, Trash2 } from 'lucide-react'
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
import { TENANT_STATUS_LABELS } from '@/lib/rs/types'
import { TenantFormDialog } from './TenantFormDialog'
import { RelatedCharges, RelatedDocuments } from './Related'

export function TenantDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const writable = useCanWrite()
  const { master, loading, error, reload } = useMaster()
  const [tab, setTab] = useState('charges')
  const [editOpen, setEditOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)

  if (loading) return <PageLoading />
  if (error) return <PageError message={error} />
  const t = master.tenantById.get(id)
  if (!t) return <PageError message="入居者が見つかりません" />
  const room = master.roomById.get(t.room_id ?? '')
  const property = room ? master.propertyById.get(room.property_id) : undefined

  return (
    <div className="space-y-6">
      <PageHeader title={t.full_name} description={[property?.name, room?.room_number].filter(Boolean).join(' ') || '部屋未割当'} backTo={room ? `/rooms/${room.id}` : '/tenants'}
        actions={writable && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setEditOpen(true)}><Pencil className="mr-2 h-4 w-4" />編集</Button>
            <Button variant="outline" className="text-destructive" onClick={() => setDeleteOpen(true)}><Trash2 className="h-4 w-4" /></Button>
          </div>
        )} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">入居者情報</CardTitle></CardHeader>
          <CardContent>
            <dl>
              <InfoRow label="状態" value={<StatusBadge statusMap={TENANT_STATUS_LABELS} status={t.status} />} />
              <InfoRow label="フリガナ" value={t.full_name_kana} />
              <InfoRow label="物件・部屋" value={room && property ? <span><Link className="text-blue-700 hover:underline" to={`/properties/${property.id}`}>{property.name}</Link> <Link className="text-blue-700 hover:underline" to={`/rooms/${room.id}`}>{room.room_number}</Link></span> : null} />
              <InfoRow label="月額" value={room ? yen(roomMonthlyTotal(room)) : null} />
              <InfoRow label="振込名義" value={t.payer_name} />
              <InfoRow label="電話番号" value={t.phone} />
              <InfoRow label="メール" value={t.email} />
              <InfoRow label="入居日" value={dateJa(t.move_in_date)} />
              <InfoRow label="契約満了日" value={dateJa(t.contract_end_date)} />
              {t.move_out_date && <InfoRow label="退去日" value={dateJa(t.move_out_date)} />}
              <InfoRow label="保証会社" value={t.guarantee_company} />
              <InfoRow label="連帯保証人" value={t.guarantor} />
              <InfoRow label="敷金・保証金" value={t.deposit !== null && t.deposit !== undefined ? yen(t.deposit) : null} />
              <InfoRow label="緊急連絡先" value={t.emergency_contact} />
              <InfoRow label="メモ" value={t.notes && <span className="whitespace-pre-wrap">{t.notes}</span>} />
            </dl>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardContent className="p-4">
            <Tabs value={tab} onValueChange={setTab}>
              <TabsList>
                <TabsTrigger value="charges">家賃の支払い状況</TabsTrigger>
                <TabsTrigger value="documents">書類</TabsTrigger>
              </TabsList>
              <TabsContent value="charges" className="mt-4"><RelatedCharges master={master} filter={{ tenant_id: id }} /></TabsContent>
              <TabsContent value="documents" className="mt-4"><RelatedDocuments master={master} filter={{ tenant_id: id }} /></TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      </div>
      <TenantFormDialog open={editOpen} onOpenChange={setEditOpen} tenant={t} master={master} onSaved={reload} />
      <ConfirmDialog open={deleteOpen} onOpenChange={setDeleteOpen} title="入居者を削除" description={`「${t.full_name}」を削除しますか？退去の場合は削除せず、編集で退去日を入力してください。`} variant="destructive" confirmLabel="削除"
        onConfirm={async () => { await softDelete('tenants', id); navigate('/tenants') }} />
    </div>
  )
}
