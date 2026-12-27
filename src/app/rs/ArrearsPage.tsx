import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Download } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { SearchBox } from '@/components/shared/SearchBox'
import { NativeSelect } from '@/components/shared/Field'
import { StatCard } from '@/components/shared/StatCard'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { useMaster } from '@/lib/rs/data'
import { currentMonth, downloadCsv, includesText, monthJa, yen } from '@/lib/rs/format'
import { chargeBalance } from '@/lib/rs/payments'
import type { RsCharge } from '@/lib/rs/types'
import { supabase, isDemoMode } from '@/lib/supabase/client'

interface ArrearRow {
  key: string
  tenantId: string | null
  tenant: string
  kana: string
  property: string
  room: string
  roomId: string | null
  phone: string
  guarantee: string
  months: string[]
  balance: number
}

export function ArrearsPage() {
  const navigate = useNavigate()
  const { master, loading: mLoading, error: mError } = useMaster()
  const [charges, setCharges] = useState<RsCharge[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [upTo, setUpTo] = useState(currentMonth())
  const [minMonths, setMinMonths] = useState('1')

  useEffect(() => {
    if (isDemoMode) { setLoading(false); return }
    void supabase.from('monthly_charges').select('*').is('deleted_at', null).neq('status', 'paid').lte('charge_month', upTo).then(({ data, error: err }) => {
      setCharges((data || []) as RsCharge[])
      setError(err?.message ?? null)
      setLoading(false)
    })
  }, [upTo])

  const rows = useMemo<ArrearRow[]>(() => {
    const map = new Map<string, ArrearRow>()
    for (const c of charges) {
      const bal = chargeBalance(c)
      if (bal <= 0) continue
      const key = c.tenant_id ?? c.room_id ?? c.id
      const t = master.tenantById.get(c.tenant_id ?? '')
      const room = master.roomById.get(c.room_id ?? '')
      const row = map.get(key) ?? {
        key, tenantId: c.tenant_id ?? null, tenant: t?.full_name ?? '—', kana: t?.full_name_kana ?? '', phone: t?.phone ?? '', guarantee: t?.guarantee_company ?? '',
        property: master.propertyById.get(c.property_id ?? room?.property_id ?? '')?.name ?? '', room: room?.room_number ?? '', roomId: room?.id ?? null, months: [], balance: 0,
      }
      row.months.push(c.charge_month)
      row.balance += bal
      map.set(key, row)
    }
    return [...map.values()].map((r) => ({ ...r, months: r.months.sort() }))
  }, [charges, master])

  const filtered = rows.filter((r) => r.months.length >= Number(minMonths) && includesText([r.tenant, r.kana, r.property, r.room, r.phone], query))

  const columns: Column<ArrearRow>[] = [
    { key: 'tenant', label: '入居者', sortValue: (r) => r.kana || r.tenant, render: (r) => <span className="font-medium text-blue-700">{r.tenant}</span> },
    { key: 'property', label: '物件・部屋', sortValue: (r) => `${r.property} ${r.room.padStart(6, '0')}`, render: (r) => `${r.property} ${r.room}` },
    { key: 'months', label: '未入金の月', sortValue: (r) => r.months.length, render: (r) => <span><span className={r.months.length >= 2 ? 'font-bold text-red-600' : ''}>{r.months.length}か月</span> <span className="text-xs text-muted-foreground">（{r.months.map(monthJa).join('、')}）</span></span> },
    { key: 'oldest', label: '最古', sortValue: (r) => r.months[0], render: (r) => monthJa(r.months[0]) },
    { key: 'balance', label: '未入金額', align: 'right', sortValue: (r) => r.balance, render: (r) => <span className="font-bold tabular-nums text-red-600">{yen(r.balance)}</span> },
    { key: 'phone', label: '電話番号', render: (r) => r.phone || '—' },
    { key: 'guarantee', label: '保証会社', sortValue: (r) => r.guarantee, render: (r) => r.guarantee || '—' },
  ]

  const exportCsv = () => downloadCsv(`未入金者一覧_${upTo}.csv`, [
    ['入居者', '物件', '部屋', '未入金月数', '未入金の月', '未入金額', '電話番号', '保証会社'],
    ...filtered.map((r) => [r.tenant, r.property, r.room, r.months.length, r.months.map(monthJa).join(' '), r.balance, r.phone, r.guarantee]),
  ])

  if (mError) return <PageError message={mError} />
  const total = filtered.reduce((s, r) => s + r.balance, 0)
  return (
    <div className="space-y-6">
      <PageHeader title="未収・滞納管理" description="入金が確認できていない入居者の一覧です"
        actions={<Button variant="outline" onClick={exportCsv}><Download className="mr-2 h-4 w-4" />CSV出力</Button>} />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="未入金者" value={`${filtered.length}人`} tone={filtered.length ? 'bad' : 'default'} />
        <StatCard label="未入金額合計" value={yen(total)} tone={total ? 'bad' : 'default'} />
        <StatCard label="2か月以上の滞納" value={`${filtered.filter((r) => r.months.length >= 2).length}人`} tone="warn" />
      </div>
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <SearchBox value={query} onChange={setQuery} placeholder="入居者名・物件名で検索" />
            <label className="flex items-center gap-2 text-sm text-muted-foreground">対象月
              <input type="month" value={upTo} onChange={(e) => e.target.value && setUpTo(e.target.value)} className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground" />まで
            </label>
            <NativeSelect value={minMonths} onChange={setMinMonths} className="sm:w-44">
              <option value="1">1か月以上</option>
              <option value="2">2か月以上</option>
              <option value="3">3か月以上</option>
            </NativeSelect>
          </div>
          {loading || mLoading ? <PageLoading /> : error ? <PageError message={error} /> : (
            <DataTable rows={filtered} columns={columns} rowKey={(r) => r.key} initialSort={{ key: 'balance', dir: 'desc' }} onRowClick={(r) => r.tenantId && navigate(`/tenants/${r.tenantId}`)} emptyMessage="未入金者はいません" />
          )}
        </CardContent>
      </Card>
    </div>
  )
}
