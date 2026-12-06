import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { TableCell, TableRow } from '@/components/ui/table'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { NativeSelect } from '@/components/shared/Field'
import { StatCard } from '@/components/shared/StatCard'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { useMaster } from '@/lib/rs/data'
import { downloadCsv, yen } from '@/lib/rs/format'
import type { RsCharge, RsExpense } from '@/lib/rs/types'
import { supabase, isDemoMode } from '@/lib/supabase/client'

interface Sum { key: string; label: string; billed: number; paid: number; expense: number; rooms?: number; occupied?: number }
const net = (s: Sum) => s.paid - s.expense
const rate = (s: Sum) => (s.billed ? s.paid / s.billed : 0)

export function ReportsPage() {
  const { master, loading: mLoading, error: mError } = useMaster()
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [charges, setCharges] = useState<RsCharge[]>([])
  const [expenses, setExpenses] = useState<RsExpense[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (isDemoMode) { setLoading(false); return }
    setLoading(true)
    void Promise.all([
      supabase.from('monthly_charges').select('*').is('deleted_at', null).gte('charge_month', `${year}-01`).lte('charge_month', `${year}-12`),
      supabase.from('property_expenses').select('*').is('deleted_at', null).gte('expense_date', `${year}-01-01`).lte('expense_date', `${year}-12-31`),
    ]).then(([c, e]) => {
      setCharges((c.data || []) as RsCharge[])
      setExpenses((e.data || []) as RsExpense[])
      setError(c.error?.message ?? e.error?.message ?? null)
      setLoading(false)
    })
  }, [year])

  const monthly = useMemo<Sum[]>(() => Array.from({ length: 12 }, (_, i) => {
    const m = `${year}-${String(i + 1).padStart(2, '0')}`
    const cs = charges.filter((c) => c.charge_month === m)
    return { key: m, label: `${i + 1}月`, billed: cs.reduce((s, c) => s + Number(c.total_amount), 0), paid: cs.reduce((s, c) => s + Number(c.paid_amount || 0), 0), expense: expenses.filter((e) => e.expense_date.startsWith(m)).reduce((s, e) => s + Number(e.amount), 0) }
  }), [charges, expenses, year])

  const byProperty = useMemo<Sum[]>(() => master.properties.map((p) => {
    const rooms = master.rooms.filter((r) => r.property_id === p.id)
    const ids = new Set(rooms.map((r) => r.id))
    const cs = charges.filter((c) => c.property_id === p.id || (c.room_id && ids.has(c.room_id)))
    return { key: p.id, label: p.name, billed: cs.reduce((s, c) => s + Number(c.total_amount), 0), paid: cs.reduce((s, c) => s + Number(c.paid_amount || 0), 0), expense: expenses.filter((e) => e.property_id === p.id).reduce((s, e) => s + Number(e.amount), 0), rooms: rooms.length, occupied: rooms.filter((r) => master.activeTenantByRoom.has(r.id)).length }
  }), [master, charges, expenses])

  const total = monthly.reduce((t, m) => ({ ...t, billed: t.billed + m.billed, paid: t.paid + m.paid, expense: t.expense + m.expense }), { key: 'total', label: '合計', billed: 0, paid: 0, expense: 0 } as Sum)

  const money = (label: string, key: 'billed' | 'paid' | 'expense'): Column<Sum> => ({ key, label, align: 'right', sortValue: (s) => s[key], render: (s) => <span className="tabular-nums">{yen(s[key])}</span> })
  const common: Column<Sum>[] = [
    money('家賃請求', 'billed'), money('入金', 'paid'),
    { key: 'unpaid', label: '未収', align: 'right', sortValue: (s) => s.billed - s.paid, render: (s) => <span className={`tabular-nums ${s.billed - s.paid > 0 ? 'text-red-600' : ''}`}>{yen(s.billed - s.paid)}</span> },
    { key: 'rate', label: '回収率', align: 'right', sortValue: rate, render: (s) => (s.billed ? `${Math.round(rate(s) * 100)}%` : '—') },
    money('費用', 'expense'),
    { key: 'net', label: '収支（入金−費用）', align: 'right', sortValue: net, render: (s) => <span className={`font-medium tabular-nums ${net(s) < 0 ? 'text-red-600' : ''}`}>{yen(net(s))}</span> },
  ]
  const totalRow = (cols: number) => (
    <TableRow className="bg-muted/40 font-bold">
      <TableCell>合計</TableCell>
      {cols === 8 && <TableCell />}
      <TableCell className="text-right tabular-nums">{yen(total.billed)}</TableCell>
      <TableCell className="text-right tabular-nums">{yen(total.paid)}</TableCell>
      <TableCell className="text-right tabular-nums">{yen(total.billed - total.paid)}</TableCell>
      <TableCell className="text-right">{total.billed ? `${Math.round(rate(total) * 100)}%` : '—'}</TableCell>
      <TableCell className="text-right tabular-nums">{yen(total.expense)}</TableCell>
      <TableCell className="text-right tabular-nums">{yen(net(total))}</TableCell>
    </TableRow>
  )

  const years = Array.from({ length: 6 }, (_, i) => String(new Date().getFullYear() + 1 - i))
  const csv = (name: string, rows: Sum[]) => downloadCsv(`${name}_${year}.csv`, [['区分', '家賃請求', '入金', '未収', '回収率', '費用', '収支'], ...rows.map((s) => [s.label, s.billed, s.paid, s.billed - s.paid, s.billed ? `${Math.round(rate(s) * 100)}%` : '', s.expense, net(s)])])

  if (mError) return <PageError message={mError} />
  return (
    <div className="space-y-6">
      <PageHeader title="レポート" description="家賃収入・入金・費用を月別、物件別に集計します"
        actions={<NativeSelect value={year} onChange={setYear} className="w-28">{years.map((y) => <option key={y} value={y}>{y}年</option>)}</NativeSelect>} />
      {loading || mLoading ? <PageLoading /> : error ? <PageError message={error} /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            <StatCard label={`${year}年 家賃請求`} value={yen(total.billed)} />
            <StatCard label="入金" value={yen(total.paid)} tone="good" sub={total.billed ? `回収率 ${Math.round(rate(total) * 100)}%` : undefined} />
            <StatCard label="費用" value={yen(total.expense)} tone="warn" />
            <StatCard label="収支（入金−費用）" value={yen(net(total))} tone={net(total) < 0 ? 'bad' : 'default'} />
          </div>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="text-base">月別</CardTitle><Button variant="outline" size="sm" onClick={() => csv('月別収支', monthly)}><Download className="mr-1 h-4 w-4" />CSV</Button></CardHeader>
            <CardContent><DataTable rows={monthly} rowKey={(s) => s.key} columns={[{ key: 'label', label: '月', render: (s) => s.label }, ...common]} footer={totalRow(7)} /></CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between pb-2"><CardTitle className="text-base">物件別</CardTitle><Button variant="outline" size="sm" onClick={() => csv('物件別収支', byProperty)}><Download className="mr-1 h-4 w-4" />CSV</Button></CardHeader>
            <CardContent><DataTable rows={byProperty} rowKey={(s) => s.key} initialSort={{ key: 'label', dir: 'asc' }} emptyMessage="物件がありません"
              columns={[{ key: 'label', label: '物件', sortValue: (s) => s.label, render: (s) => s.label }, { key: 'occ', label: '入居率', align: 'right', sortValue: (s) => (s.rooms ? (s.occupied ?? 0) / s.rooms : -1), render: (s) => (s.rooms ? `${s.occupied}/${s.rooms}室` : '—') }, ...common]} footer={totalRow(8)} /></CardContent>
          </Card>
        </>
      )}
    </div>
  )
}
