import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { Field, NativeSelect } from '@/components/shared/Field'
import { StatCard } from '@/components/shared/StatCard'
import { FormError, PageError, PageLoading } from '@/components/shared/PageState'
import { saveRow, selectAll, softDelete, useCanWrite, useCompanyId } from '@/lib/rs/data'
import { nullableNumber, nullableText, yen } from '@/lib/rs/format'
import type { RsBankAccount } from '@/lib/rs/types'

const ACCOUNT_TYPES: Record<string, string> = { ordinary: '普通', current: '当座', savings: '貯蓄' }
const EMPTY = { bank_name: '', branch_name: '', account_type: 'ordinary', account_number: '', account_holder: '', balance: '', notes: '' }

export function BankAccountsPage() {
  const navigate = useNavigate()
  const writable = useCanWrite()
  const companyId = useCompanyId()
  const [rows, setRows] = useState<RsBankAccount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<RsBankAccount | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(EMPTY)
  const [formError, setFormError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try { setRows(await selectAll<RsBankAccount>('bank_accounts', 'bank_name')); setError(null) } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  const openForm = (a: RsBankAccount | null) => {
    setEditing(a)
    setFormError(null)
    setForm(a ? { bank_name: a.bank_name, branch_name: a.branch_name ?? '', account_type: a.account_type ?? 'ordinary', account_number: a.account_number ?? '', account_holder: a.account_holder ?? '', balance: a.balance === null || a.balance === undefined ? '' : String(a.balance), notes: a.notes ?? '' } : EMPTY)
    setOpen(true)
  }

  const submit = async () => {
    if (!form.bank_name.trim()) { setFormError('銀行名を入力してください'); return }
    try {
      await saveRow('bank_accounts', editing?.id ?? null, {
        company_id: editing?.company_id ?? companyId,
        bank_name: form.bank_name.trim(), branch_name: nullableText(form.branch_name), account_type: form.account_type,
        account_number: nullableText(form.account_number), account_holder: nullableText(form.account_holder), balance: nullableNumber(form.balance) ?? 0, notes: nullableText(form.notes),
      })
      setOpen(false)
      void load()
    } catch (e) { setFormError(e instanceof Error ? e.message : String(e)) }
  }

  const columns: Column<RsBankAccount>[] = [
    { key: 'bank', label: '銀行・支店', sortValue: (a) => `${a.bank_name} ${a.branch_name ?? ''}`, render: (a) => <span className="font-medium text-blue-700">{a.bank_name} {a.branch_name}</span> },
    { key: 'type', label: '種別', render: (a) => ACCOUNT_TYPES[a.account_type ?? ''] ?? a.account_type ?? '—' },
    { key: 'number', label: '口座番号', render: (a) => a.account_number || '—' },
    { key: 'holder', label: '名義', sortValue: (a) => a.account_holder, render: (a) => a.account_holder || '—' },
    { key: 'balance', label: '残高', align: 'right', sortValue: (a) => Number(a.balance || 0), render: (a) => <span className="font-medium tabular-nums">{yen(a.balance)}</span> },
    { key: 'actions', label: '', align: 'right', render: (a) => writable && (
      <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openForm(a)}><Pencil className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={async () => { if (confirm(`「${a.bank_name}」を削除しますか？`)) { await softDelete('bank_accounts', a.id); void load() } }}><Trash2 className="h-4 w-4" /></Button>
      </div>
    ) },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="銀行口座管理" description="家賃の入金口座・支払口座を登録します。口座をクリックすると取引を表示します"
        actions={writable && <Button onClick={() => openForm(null)}><Plus className="mr-2 h-4 w-4" />口座を追加</Button>} />
      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard label="口座数" value={rows.length} />
        <StatCard label="残高合計" value={yen(rows.reduce((s, a) => s + Number(a.balance || 0), 0))} />
      </div>
      <Card><CardContent className="p-4">
        {loading ? <PageLoading /> : error ? <PageError message={error} /> : <DataTable rows={rows} columns={columns} rowKey={(a) => a.id} onRowClick={(a) => navigate(`/bank-transactions?account=${a.id}`)} emptyMessage="口座が登録されていません" />}
      </CardContent></Card>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent onClose={() => setOpen(false)}>
          <DialogHeader><DialogTitle>{editing ? '口座を編集' : '口座を追加'}</DialogTitle></DialogHeader>
          <div className="grid gap-4 py-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><FormError message={formError} /></div>
            <Field label="銀行名" required><Input value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} /></Field>
            <Field label="支店名"><Input value={form.branch_name} onChange={(e) => setForm({ ...form, branch_name: e.target.value })} /></Field>
            <Field label="種別"><NativeSelect value={form.account_type} onChange={(v) => setForm({ ...form, account_type: v })}>{Object.entries(ACCOUNT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
            <Field label="口座番号"><Input value={form.account_number} onChange={(e) => setForm({ ...form, account_number: e.target.value })} /></Field>
            <Field label="口座名義"><Input value={form.account_holder} onChange={(e) => setForm({ ...form, account_holder: e.target.value })} /></Field>
            <Field label="残高（円）"><Input inputMode="numeric" value={form.balance} onChange={(e) => setForm({ ...form, balance: e.target.value })} className="text-right" /></Field>
            <Field label="メモ" className="sm:col-span-2"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>キャンセル</Button><Button onClick={submit}>保存</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
