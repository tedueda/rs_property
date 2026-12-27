import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, Pencil, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { SearchBox } from '@/components/shared/SearchBox'
import { NativeSelect } from '@/components/shared/Field'
import { StatCard } from '@/components/shared/StatCard'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { softDelete, useCanWrite, useMaster } from '@/lib/rs/data'
import { dateJa, downloadCsv, includesText, yen } from '@/lib/rs/format'
import { EXPENSE_CATEGORIES, RECURRENCE_LABELS, type RsExpense } from '@/lib/rs/types'
import { supabase, isDemoMode } from '@/lib/supabase/client'
import { ExpenseFormDialog } from './ExpenseFormDialog'

export function ExpensesPage() {
  const writable = useCanWrite()
  const { master, loading: mLoading, error: mError } = useMaster()
  const [rows, setRows] = useState<RsExpense[]>([])
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [propertyId, setPropertyId] = useState('')
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<RsExpense | null>(null)
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    if (isDemoMode) { setLoading(false); return }
    setLoading(true)
    const { data, error: err } = await supabase.from('property_expenses').select('*').is('deleted_at', null).gte('expense_date', `${year}-01-01`).lte('expense_date', `${year}-12-31`).order('expense_date', { ascending: false })
    setRows((data || []) as RsExpense[])
    setError(err?.message ?? null)
    setLoading(false)
  }, [year])
  useEffect(() => { void load() }, [load])

  const propName = (e: RsExpense) => master.propertyById.get(e.property_id)?.name ?? '—'
  const filtered = rows.filter((e) => (!propertyId || e.property_id === propertyId) && (!category || e.category === category) && includesText([propName(e), e.vendor_name, e.description, e.category], query))
  const total = filtered.reduce((s, e) => s + Number(e.amount), 0)
  const byCategory = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of filtered) m.set(e.category, (m.get(e.category) ?? 0) + Number(e.amount))
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [filtered])

  const columns: Column<RsExpense>[] = [
    { key: 'date', label: '日付', sortValue: (e) => e.expense_date, render: (e) => dateJa(e.expense_date) },
    { key: 'property', label: '物件・部屋', sortValue: (e) => propName(e), render: (e) => <Link className="text-blue-700 hover:underline" to={`/properties/${e.property_id}`}>{propName(e)}{e.room_id ? ` ${master.roomById.get(e.room_id)?.room_number ?? ''}` : ''}</Link> },
    { key: 'cat', label: '区分', sortValue: (e) => e.category, render: (e) => e.category },
    { key: 'vendor', label: '支払先', sortValue: (e) => e.vendor_name, render: (e) => e.vendor_name || '—' },
    { key: 'desc', label: '内容', render: (e) => e.description || '—' },
    { key: 'rec', label: '頻度', render: (e) => RECURRENCE_LABELS[e.recurrence] ?? e.recurrence },
    { key: 'amount', label: '金額', align: 'right', sortValue: (e) => Number(e.amount), render: (e) => <span className="font-medium tabular-nums">{yen(e.amount)}</span> },
    { key: 'actions', label: '', align: 'right', render: (e) => writable && (
      <div className="flex justify-end gap-1">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEditing(e); setOpen(true) }}><Pencil className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={async () => { if (confirm('この費用を削除しますか？')) { await softDelete('property_expenses', e.id); void load() } }}><Trash2 className="h-4 w-4" /></Button>
      </div>
    ) },
  ]

  const years = Array.from({ length: 6 }, (_, i) => String(new Date().getFullYear() + 1 - i))
  if (mError) return <PageError message={mError} />
  return (
    <div className="space-y-6">
      <PageHeader title="費用管理" description="物件・部屋ごとの修繕費、保険料、セキュリティ会社などの運営費を管理します"
        actions={<div className="flex gap-2">
          <Button variant="outline" onClick={() => downloadCsv(`費用_${year}.csv`, [['日付', '物件', '部屋', '区分', '支払先', '内容', '頻度', '金額'], ...filtered.map((e) => [e.expense_date, propName(e), master.roomById.get(e.room_id ?? '')?.room_number, e.category, e.vendor_name, e.description, RECURRENCE_LABELS[e.recurrence], e.amount])])}><Download className="mr-2 h-4 w-4" />CSV</Button>
          {writable && <Button onClick={() => { setEditing(null); setOpen(true) }}><Plus className="mr-2 h-4 w-4" />費用を追加</Button>}
        </div>} />
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={`${year}年の費用合計`} value={yen(total)} sub={`${filtered.length}件`} />
        <Card className="sm:col-span-2"><CardContent className="flex flex-wrap gap-x-6 gap-y-1 p-4 text-sm">
          {byCategory.length === 0 ? <span className="text-muted-foreground">区分別の内訳はまだありません</span> : byCategory.map(([c, v]) => <span key={c}><span className="text-muted-foreground">{c}</span> <b className="tabular-nums">{yen(v)}</b></span>)}
        </CardContent></Card>
      </div>
      <Card><CardContent className="space-y-4 p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchBox value={query} onChange={setQuery} placeholder="物件名・支払先・内容で検索" />
          <NativeSelect value={year} onChange={setYear} className="sm:w-28">{years.map((y) => <option key={y} value={y}>{y}年</option>)}</NativeSelect>
          <NativeSelect value={propertyId} onChange={setPropertyId} className="sm:w-56"><option value="">すべての物件</option>{master.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect>
          <NativeSelect value={category} onChange={setCategory} className="sm:w-40"><option value="">すべての区分</option>{EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}</NativeSelect>
        </div>
        {loading || mLoading ? <PageLoading /> : error ? <PageError message={error} /> : <DataTable rows={filtered} columns={columns} rowKey={(e) => e.id} initialSort={{ key: 'date', dir: 'desc' }} emptyMessage="費用の登録はありません" />}
      </CardContent></Card>
      <ExpenseFormDialog open={open} onOpenChange={setOpen} expense={editing} master={master} defaults={propertyId ? { property_id: propertyId } : undefined} onSaved={load} />
    </div>
  )
}
