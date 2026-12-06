import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { SearchBox } from '@/components/shared/SearchBox'
import { NativeSelect } from '@/components/shared/Field'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { selectAll, softDelete, useCanWrite, useMaster } from '@/lib/rs/data'
import { dateJa, includesText } from '@/lib/rs/format'
import type { RsDocument, RsDocumentCategory } from '@/lib/rs/types'
import { DocumentFormDialog } from './DocumentFormDialog'
import { openDocumentFile } from '@/lib/rs/documents'

export function DocumentsPage() {
  const writable = useCanWrite()
  const { master, loading: mLoading, error: mError } = useMaster()
  const [rows, setRows] = useState<RsDocument[]>([])
  const [categories, setCategories] = useState<RsDocumentCategory[]>([])
  const [query, setQuery] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [propertyId, setPropertyId] = useState('')
  const [expiring, setExpiring] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<RsDocument | null>(null)
  const [open, setOpen] = useState(false)

  const load = useCallback(async () => {
    try {
      const [d, c] = await Promise.all([selectAll<RsDocument>('documents', 'created_at', false), selectAll<RsDocumentCategory>('document_categories', 'sort_order')])
      setRows(d); setCategories(c); setError(null)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  const soon = new Date(); soon.setDate(soon.getDate() + 90)
  const soonStr = soon.toISOString().slice(0, 10)
  const catName = (d: RsDocument) => categories.find((c) => c.id === d.category_id)?.category_name ?? '未分類'
  const propName = (d: RsDocument) => master.propertyById.get(d.property_id ?? '')?.name ?? ''
  const target = (d: RsDocument) => [master.roomById.get(d.room_id ?? '')?.room_number, master.tenantById.get(d.tenant_id ?? '')?.full_name].filter(Boolean).join(' / ')

  const filtered = rows.filter((d) => (!categoryId || d.category_id === categoryId) && (!propertyId || d.property_id === propertyId) && (!expiring || (!!d.contract_end_date && d.contract_end_date <= soonStr))
    && includesText([d.title, d.file_name, propName(d), target(d), d.notes], query))

  const columns: Column<RsDocument>[] = [
    { key: 'title', label: '書類名', sortValue: (d) => d.title, render: (d) => <div><div className="font-medium">{d.title}</div>{d.file_name && <div className="text-xs text-muted-foreground">{d.file_name}</div>}</div> },
    { key: 'cat', label: 'カテゴリ', sortValue: (d) => catName(d), render: (d) => catName(d) },
    { key: 'property', label: '物件', sortValue: (d) => propName(d), render: (d) => d.property_id ? <Link className="text-blue-700 hover:underline" to={`/properties/${d.property_id}`}>{propName(d)}</Link> : '—' },
    { key: 'target', label: '部屋 / 入居者', render: (d) => target(d) || '—' },
    { key: 'issue', label: '発行日', sortValue: (d) => d.issue_date, render: (d) => dateJa(d.issue_date) },
    { key: 'end', label: '期限', sortValue: (d) => d.contract_end_date, render: (d) => <span className={d.contract_end_date && d.contract_end_date <= soonStr ? 'font-medium text-red-600' : ''}>{dateJa(d.contract_end_date)}</span> },
    { key: 'actions', label: '', align: 'right', render: (d) => (
      <div className="flex justify-end gap-1">
        {d.file_path && <Button variant="ghost" size="sm" onClick={() => openDocumentFile(d.file_path!)}><FileText className="mr-1 h-4 w-4" />開く</Button>}
        {writable && <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEditing(d); setOpen(true) }}><Pencil className="h-4 w-4" /></Button>}
        {writable && <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={async () => { if (confirm('この書類を削除しますか？')) { await softDelete('documents', d.id); void load() } }}><Trash2 className="h-4 w-4" /></Button>}
      </div>
    ) },
  ]

  if (mError) return <PageError message={mError} />
  return (
    <div className="space-y-6">
      <PageHeader title="書類管理" description="物件・部屋・入居者に紐づく契約書、保険証券、図面などを一元管理します"
        actions={writable && <Button onClick={() => { setEditing(null); setOpen(true) }}><Plus className="mr-2 h-4 w-4" />書類を登録</Button>} />
      <Card><CardContent className="space-y-4 p-4">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SearchBox value={query} onChange={setQuery} placeholder="書類名・物件名・入居者名で検索" />
          <NativeSelect value={categoryId} onChange={setCategoryId} className="sm:w-44"><option value="">すべてのカテゴリ</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.category_name}</option>)}</NativeSelect>
          <NativeSelect value={propertyId} onChange={setPropertyId} className="sm:w-56"><option value="">すべての物件</option>{master.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</NativeSelect>
          <label className="flex items-center gap-2 whitespace-nowrap text-sm"><input type="checkbox" checked={expiring} onChange={(e) => setExpiring(e.target.checked)} />90日以内に期限</label>
        </div>
        <p className="text-sm text-muted-foreground">{filtered.length}件</p>
        {loading || mLoading ? <PageLoading /> : error ? <PageError message={error} /> : <DataTable rows={filtered} columns={columns} rowKey={(d) => d.id} initialSort={{ key: 'property', dir: 'asc' }} emptyMessage="書類がありません" />}
      </CardContent></Card>
      <DocumentFormDialog open={open} onOpenChange={setOpen} document={editing} master={master} defaults={propertyId ? { property_id: propertyId } : undefined} onSaved={load} />
    </div>
  )
}
