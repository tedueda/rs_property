import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FilePlus2, Trash2, Wallet } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { SearchBox } from '@/components/shared/SearchBox'
import { NativeSelect } from '@/components/shared/Field'
import { StatCard } from '@/components/shared/StatCard'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { softDelete, useCanWrite, useCompanyId, useMaster } from '@/lib/rs/data'
import { currentMonth, downloadCsv, includesText, monthJa, yen } from '@/lib/rs/format'
import { chargeBalance } from '@/lib/rs/payments'
import { CHARGE_STATUS_LABELS, type RsCharge } from '@/lib/rs/types'
import { supabase, isDemoMode } from '@/lib/supabase/client'
import { MonthPicker } from './MonthPicker'
import { PaymentDialog } from './PaymentDialog'

export function ChargesPage() {
  const writable = useCanWrite()
  const companyId = useCompanyId()
  const { master, loading: mLoading, error: mError } = useMaster()
  const [month, setMonth] = useState(currentMonth())
  const [charges, setCharges] = useState<RsCharge[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [genOpen, setGenOpen] = useState(false)
  const [paying, setPaying] = useState<RsCharge | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (isDemoMode) { setLoading(false); return }
    setLoading(true)
    const { data, error: err } = await supabase.from('monthly_charges').select('*').is('deleted_at', null).eq('charge_month', month)
    setCharges((data || []) as RsCharge[])
    setError(err?.message ?? null)
    setLoading(false)
  }, [month])
  useEffect(() => { void load() }, [load])

  const label = (c: RsCharge) => {
    const room = master.roomById.get(c.room_id ?? '')
    return `${master.propertyById.get(c.property_id ?? room?.property_id ?? '')?.name ?? ''} ${room?.room_number ?? ''}`.trim()
  }

  const candidates = useMemo(() => {
    const existing = new Set(charges.map((c) => c.tenant_id))
    return master.tenants.filter((t) => t.status === 'active' && t.room_id && master.roomById.has(t.room_id) && !existing.has(t.id))
  }, [master, charges])

  const generate = async () => {
    const [y, m] = month.split('-').map(Number)
    const due = new Date(y, m - 1, 0)
    const dueDate = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')}`
    const rows = candidates.map((t) => {
      const r = master.roomById.get(t.room_id!)!
      const other = Number(r.water_fee || 0) + Number(r.parking_fee || 0) + Number(r.other_fee || 0)
      const total = Number(r.rent_amount || 0) + Number(r.management_fee || 0) + other
      return { company_id: t.company_id || companyId, property_id: r.property_id, room_id: r.id, tenant_id: t.id, charge_month: month, rent_amount: Number(r.rent_amount || 0), management_fee: Number(r.management_fee || 0), other_charges: other, total_amount: total, paid_amount: 0, status: 'unpaid', due_date: dueDate }
    }).filter((r) => r.total_amount > 0)
    if (rows.length === 0) { setMessage('作成できる請求がありません（入居中で月額が設定された部屋が対象です）'); return }
    const { error: err } = await supabase.from('monthly_charges').insert(rows)
    if (err) throw new Error(err.message)
    setMessage(`${monthJa(month)}分の請求を${rows.length}件作成しました`)
    await load()
  }

  const filtered = charges.filter((c) => (!status || c.status === status) && includesText([label(c), master.tenantById.get(c.tenant_id ?? '')?.full_name, master.tenantById.get(c.tenant_id ?? '')?.full_name_kana], query))
  const total = charges.reduce((s, c) => s + Number(c.total_amount), 0)
  const paid = charges.reduce((s, c) => s + Number(c.paid_amount || 0), 0)

  const columns: Column<RsCharge>[] = [
    { key: 'room', label: '物件・部屋', sortValue: (c) => label(c), render: (c) => c.room_id ? <Link className="text-blue-700 hover:underline" to={`/rooms/${c.room_id}`}>{label(c)}</Link> : label(c) },
    { key: 'tenant', label: '入居者', sortValue: (c) => master.tenantById.get(c.tenant_id ?? '')?.full_name, render: (c) => c.tenant_id ? <Link className="hover:underline" to={`/tenants/${c.tenant_id}`}>{master.tenantById.get(c.tenant_id)?.full_name ?? '—'}</Link> : '—' },
    { key: 'rent', label: '賃料', align: 'right', sortValue: (c) => Number(c.rent_amount || 0), render: (c) => yen(c.rent_amount) },
    { key: 'fee', label: '共益費', align: 'right', render: (c) => yen(c.management_fee) },
    { key: 'other', label: 'その他', align: 'right', render: (c) => yen(c.other_charges) },
    { key: 'total', label: '請求額', align: 'right', sortValue: (c) => Number(c.total_amount), render: (c) => <span className="font-medium tabular-nums">{yen(c.total_amount)}</span> },
    { key: 'paid', label: '入金額', align: 'right', sortValue: (c) => Number(c.paid_amount), render: (c) => yen(c.paid_amount) },
    { key: 'status', label: '状態', sortValue: (c) => c.status, render: (c) => <StatusBadge statusMap={CHARGE_STATUS_LABELS} status={c.status} /> },
    { key: 'actions', label: '', align: 'right', render: (c) => writable && (
      <div className="flex justify-end gap-1">
        {c.status !== 'paid' && <Button variant="outline" size="sm" onClick={() => setPaying(c)}><Wallet className="mr-1 h-3.5 w-3.5" />入金</Button>}
        {Number(c.paid_amount) === 0 && <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={async () => { if (confirm('この請求を削除しますか？')) { await softDelete('monthly_charges', c.id); void load() } }}><Trash2 className="h-4 w-4" /></Button>}
      </div>
    ) },
  ]

  const exportCsv = () => downloadCsv(`家賃請求_${month}.csv`, [
    ['物件・部屋', '入居者', '賃料', '共益費', 'その他', '請求額', '入金額', '残額', '状態'],
    ...filtered.map((c) => [label(c), master.tenantById.get(c.tenant_id ?? '')?.full_name, c.rent_amount, c.management_fee, c.other_charges, c.total_amount, c.paid_amount, chargeBalance(c), CHARGE_STATUS_LABELS[c.status]?.label]),
  ])

  if (mError) return <PageError message={mError} />
  return (
    <div className="space-y-6">
      <PageHeader title="家賃請求管理" description="入居中の部屋の月額から、毎月の請求を一括で作成します"
        actions={<div className="flex gap-2">
          <Button variant="outline" onClick={exportCsv}><Download className="mr-2 h-4 w-4" />CSV</Button>
          {writable && <Button onClick={() => setGenOpen(true)} disabled={candidates.length === 0}><FilePlus2 className="mr-2 h-4 w-4" />{monthJa(month)}分を一括作成{candidates.length > 0 ? `（${candidates.length}件）` : ''}</Button>}
        </div>} />
      <div className="flex flex-wrap items-center gap-3"><MonthPicker value={month} onChange={setMonth} />{message && <span className="text-sm text-green-700">{message}</span>}</div>
      <div className="grid gap-4 sm:grid-cols-4">
        <StatCard label="請求件数" value={charges.length} />
        <StatCard label="請求額" value={yen(total)} />
        <StatCard label="入金済" value={yen(paid)} tone="good" sub={total ? `回収率 ${Math.round((paid / total) * 100)}%` : undefined} />
        <StatCard label="未入金" value={yen(total - paid)} tone={total - paid > 0 ? 'bad' : 'default'} sub={`${charges.filter((c) => c.status !== 'paid').length}件`} />
      </div>
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-2 sm:flex-row">
            <SearchBox value={query} onChange={setQuery} placeholder="物件名・入居者名で検索" />
            <NativeSelect value={status} onChange={setStatus} className="sm:w-40">
              <option value="">すべての状態</option>
              {Object.entries(CHARGE_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </NativeSelect>
          </div>
          {loading || mLoading ? <PageLoading /> : error ? <PageError message={error} /> : (
            <DataTable rows={filtered} columns={columns} rowKey={(c) => c.id} initialSort={{ key: 'room', dir: 'asc' }} emptyMessage={`${monthJa(month)}分の請求はまだありません`} />
          )}
        </CardContent>
      </Card>
      <ConfirmDialog open={genOpen} onOpenChange={setGenOpen} title="請求を一括作成" description={`入居中の${candidates.length}件について、${monthJa(month)}分の請求を部屋の月額で作成します。作成済みの入居者は対象外です。`} confirmLabel="作成する"
        onConfirm={async () => { try { await generate() } catch (e) { setMessage(e instanceof Error ? e.message : String(e)) } setGenOpen(false) }} />
      <PaymentDialog open={!!paying} onOpenChange={(o) => !o && setPaying(null)} charge={paying} label={paying ? `${label(paying)} ${master.tenantById.get(paying.tenant_id ?? '')?.full_name ?? ''}` : ''} onSaved={load} />
    </div>
  )
}
