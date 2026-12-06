import { useCallback, useEffect, useState } from 'react'
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { softDelete, useCanWrite, type Master } from '@/lib/rs/data'
import { dateJa, monthJa, yen } from '@/lib/rs/format'
import { CHARGE_STATUS_LABELS, RECURRENCE_LABELS, type RsCharge, type RsDocument, type RsExpense } from '@/lib/rs/types'
import { supabase, isDemoMode } from '@/lib/supabase/client'
import { ExpenseFormDialog } from './ExpenseFormDialog'
import { DocumentFormDialog } from './DocumentFormDialog'
import { openDocumentFile } from '@/lib/rs/documents'

export type RelatedFilter = { property_id?: string; room_id?: string; tenant_id?: string }

function useFiltered<T>(table: string, filter: RelatedFilter, order: string) {
  const [rows, setRows] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const key = JSON.stringify(filter)
  const reload = useCallback(async () => {
    if (isDemoMode) { setLoading(false); return }
    setLoading(true)
    let q = supabase.from(table).select('*').is('deleted_at', null)
    for (const [k, v] of Object.entries(JSON.parse(key) as RelatedFilter)) if (v) q = q.eq(k, v)
    const { data, error: err } = await q.order(order, { ascending: false })
    setRows((data || []) as T[])
    setError(err?.message ?? null)
    setLoading(false)
  }, [table, key, order])
  useEffect(() => { void reload() }, [reload])
  return { rows, loading, error, reload }
}

export function RelatedCharges({ master, filter }: { master: Master; filter: RelatedFilter }) {
  const { rows, loading, error } = useFiltered<RsCharge>('monthly_charges', filter, 'charge_month')
  if (loading) return <PageLoading />
  if (error) return <PageError message={error} />
  const unpaid = rows.reduce((s, c) => s + Math.max(0, Number(c.total_amount) - Number(c.paid_amount)), 0)
  const columns: Column<RsCharge>[] = [
    { key: 'month', label: '対象月', sortValue: (c) => c.charge_month, render: (c) => monthJa(c.charge_month) },
    { key: 'tenant', label: '入居者', sortValue: (c) => master.tenantById.get(c.tenant_id ?? '')?.full_name, render: (c) => master.tenantById.get(c.tenant_id ?? '')?.full_name ?? '—' },
    { key: 'room', label: '部屋', sortValue: (c) => master.roomById.get(c.room_id ?? '')?.room_number, render: (c) => master.roomById.get(c.room_id ?? '')?.room_number ?? '—' },
    { key: 'total', label: '請求額', align: 'right', sortValue: (c) => Number(c.total_amount), render: (c) => yen(c.total_amount) },
    { key: 'paid', label: '入金額', align: 'right', sortValue: (c) => Number(c.paid_amount), render: (c) => yen(c.paid_amount) },
    { key: 'status', label: '状態', sortValue: (c) => c.status, render: (c) => <StatusBadge statusMap={CHARGE_STATUS_LABELS} status={c.status} /> },
  ]
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">未入金合計 <span className={unpaid > 0 ? 'font-bold text-red-600' : 'font-bold'}>{yen(unpaid)}</span></p>
      <DataTable rows={rows} columns={columns} rowKey={(c) => c.id} initialSort={{ key: 'month', dir: 'desc' }} emptyMessage="請求データがありません（家賃請求管理で作成できます）" />
    </div>
  )
}

export function RelatedDocuments({ master, filter }: { master: Master; filter: RelatedFilter }) {
  const writable = useCanWrite()
  const { rows, loading, error, reload } = useFiltered<RsDocument>('documents', filter, 'created_at')
  const [editing, setEditing] = useState<RsDocument | null>(null)
  const [open, setOpen] = useState(false)
  if (loading) return <PageLoading />
  if (error) return <PageError message={error} />
  const columns: Column<RsDocument>[] = [
    { key: 'title', label: '書類名', sortValue: (d) => d.title, render: (d) => <span className="font-medium">{d.title}</span> },
    { key: 'target', label: '対象', render: (d) => [master.roomById.get(d.room_id ?? '')?.room_number, master.tenantById.get(d.tenant_id ?? '')?.full_name].filter(Boolean).join(' / ') || '物件全体' },
    { key: 'issue', label: '発行日', sortValue: (d) => d.issue_date, render: (d) => dateJa(d.issue_date) },
    { key: 'end', label: '期限', sortValue: (d) => d.contract_end_date, render: (d) => dateJa(d.contract_end_date) },
    { key: 'actions', label: '', align: 'right', render: (d) => (
      <div className="flex justify-end gap-1">
        {d.file_path && <Button variant="ghost" size="sm" onClick={() => openDocumentFile(d.file_path!)}><FileText className="mr-1 h-4 w-4" />開く</Button>}
        {writable && <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEditing(d); setOpen(true) }}><Pencil className="h-4 w-4" /></Button>}
        {writable && <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={async () => { if (confirm('この書類を削除しますか？')) { await softDelete('documents', d.id); void reload() } }}><Trash2 className="h-4 w-4" /></Button>}
      </div>
    ) },
  ]
  return (
    <div className="space-y-3">
      {writable && <div className="flex justify-end"><Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus className="mr-1 h-4 w-4" />書類を登録</Button></div>}
      <DataTable rows={rows} columns={columns} rowKey={(d) => d.id} emptyMessage="書類がありません" />
      <DocumentFormDialog open={open} onOpenChange={setOpen} document={editing} master={master} defaults={filter} onSaved={reload} />
    </div>
  )
}

export function RelatedExpenses({ master, filter }: { master: Master; filter: RelatedFilter }) {
  const writable = useCanWrite()
  const { rows, loading, error, reload } = useFiltered<RsExpense>('property_expenses', filter, 'expense_date')
  const [editing, setEditing] = useState<RsExpense | null>(null)
  const [open, setOpen] = useState(false)
  if (loading) return <PageLoading />
  if (error) return <PageError message={error} />
  const year = String(new Date().getFullYear())
  const yearTotal = rows.filter((e) => e.expense_date.startsWith(year)).reduce((s, e) => s + Number(e.amount), 0)
  const columns: Column<RsExpense>[] = [
    { key: 'date', label: '日付', sortValue: (e) => e.expense_date, render: (e) => dateJa(e.expense_date) },
    { key: 'cat', label: '区分', sortValue: (e) => e.category, render: (e) => e.category },
    { key: 'room', label: '部屋', render: (e) => master.roomById.get(e.room_id ?? '')?.room_number ?? '全体' },
    { key: 'desc', label: '内容・支払先', render: (e) => [e.description, e.vendor_name].filter(Boolean).join(' / ') || '—' },
    { key: 'rec', label: '頻度', render: (e) => RECURRENCE_LABELS[e.recurrence] ?? e.recurrence },
    { key: 'amount', label: '金額', align: 'right', sortValue: (e) => Number(e.amount), render: (e) => <span className="tabular-nums">{yen(e.amount)}</span> },
    { key: 'actions', label: '', align: 'right', render: (e) => writable && (
      <div className="flex justify-end gap-1">
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEditing(e); setOpen(true) }}><Pencil className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={async () => { if (confirm('この費用を削除しますか？')) { await softDelete('property_expenses', e.id); void reload() } }}><Trash2 className="h-4 w-4" /></Button>
      </div>
    ) },
  ]
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{year}年の費用合計 <span className="font-bold text-foreground">{yen(yearTotal)}</span></p>
        {writable && <Button size="sm" onClick={() => { setEditing(null); setOpen(true) }}><Plus className="mr-1 h-4 w-4" />費用を追加</Button>}
      </div>
      <DataTable rows={rows} columns={columns} rowKey={(e) => e.id} initialSort={{ key: 'date', dir: 'desc' }} emptyMessage="費用の登録はありません" />
      <ExpenseFormDialog open={open} onOpenChange={setOpen} expense={editing} master={master} defaults={filter} onSaved={reload} />
    </div>
  )
}
