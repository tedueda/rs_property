import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { UserPlus } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { SearchBox } from '@/components/shared/SearchBox'
import { NativeSelect } from '@/components/shared/Field'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { useCanWrite, useMaster } from '@/lib/rs/data'
import { dateJa, includesText, roomMonthlyTotal, yen } from '@/lib/rs/format'
import { TENANT_STATUS_LABELS, type RsTenant } from '@/lib/rs/types'
import { TenantFormDialog } from './TenantFormDialog'

export function TenantsPage() {
  const navigate = useNavigate()
  const writable = useCanWrite()
  const { master, loading, error, reload } = useMaster()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('active')
  const [propertyId, setPropertyId] = useState('')
  const [formOpen, setFormOpen] = useState(false)

  const propName = (t: RsTenant) => master.propertyById.get(master.roomById.get(t.room_id ?? '')?.property_id ?? '')?.name
  const roomNo = (t: RsTenant) => master.roomById.get(t.room_id ?? '')?.room_number

  const filtered = useMemo(() => master.tenants.filter((t) => {
    if (status && t.status !== status) return false
    if (propertyId && master.roomById.get(t.room_id ?? '')?.property_id !== propertyId) return false
    return includesText([t.full_name, t.full_name_kana, t.payer_name, t.phone, propName(t), roomNo(t)], query)
  }), [master, query, status, propertyId]) // eslint-disable-line react-hooks/exhaustive-deps

  const columns: Column<RsTenant>[] = [
    { key: 'name', label: '入居者', sortValue: (t) => t.full_name_kana || t.full_name, render: (t) => <div><div className="font-medium text-blue-700">{t.full_name}</div>{t.full_name_kana && <div className="text-xs text-muted-foreground">{t.full_name_kana}</div>}</div> },
    { key: 'property', label: '物件', sortValue: (t) => propName(t), render: (t) => propName(t) ?? '—' },
    { key: 'room', label: '部屋', sortValue: (t) => roomNo(t), render: (t) => roomNo(t) ?? '—' },
    { key: 'status', label: '状態', sortValue: (t) => t.status, render: (t) => <StatusBadge statusMap={TENANT_STATUS_LABELS} status={t.status} /> },
    { key: 'movein', label: '入居日', sortValue: (t) => t.move_in_date, render: (t) => dateJa(t.move_in_date) },
    { key: 'guarantee', label: '保証会社', sortValue: (t) => t.guarantee_company, render: (t) => t.guarantee_company || '—' },
    { key: 'monthly', label: '月額', align: 'right', sortValue: (t) => { const r = master.roomById.get(t.room_id ?? ''); return r ? roomMonthlyTotal(r) : 0 }, render: (t) => { const r = master.roomById.get(t.room_id ?? ''); return r ? yen(roomMonthlyTotal(r)) : '—' } },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="入居者管理" description="入居者をクリックすると契約内容・家賃の支払い状況・書類を確認できます"
        actions={writable && <Button onClick={() => setFormOpen(true)}><UserPlus className="mr-2 h-4 w-4" />入居者を追加</Button>} />
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <SearchBox value={query} onChange={setQuery} placeholder="氏名・フリガナ・物件名・電話番号で検索" />
            <NativeSelect value={propertyId} onChange={setPropertyId} className="sm:w-56">
              <option value="">すべての物件</option>
              {master.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
            <NativeSelect value={status} onChange={setStatus} className="sm:w-40">
              <option value="">すべて</option>
              {Object.entries(TENANT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </NativeSelect>
          </div>
          <p className="text-sm text-muted-foreground">{filtered.length}件</p>
          {loading ? <PageLoading /> : error ? <PageError message={error} /> : (
            <DataTable rows={filtered} columns={columns} rowKey={(t) => t.id} initialSort={{ key: 'property', dir: 'asc' }} onRowClick={(t) => navigate(`/tenants/${t.id}`)} emptyMessage="該当する入居者がいません" />
          )}
        </CardContent>
      </Card>
      <TenantFormDialog open={formOpen} onOpenChange={setFormOpen} tenant={null} master={master} onSaved={reload} />
    </div>
  )
}
