import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Plus, Trash2, Upload } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { SearchBox } from '@/components/shared/SearchBox'
import { Field, NativeSelect } from '@/components/shared/Field'
import { StatCard } from '@/components/shared/StatCard'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { FormError, PageError, PageLoading } from '@/components/shared/PageState'
import { selectAll, softDelete, useCanWrite } from '@/lib/rs/data'
import { currentMonth, dateJa, includesText, monthEnd, monthJa, nullableText, toNumber, yen } from '@/lib/rs/format'
import { MATCH_STATUS_LABELS, type RsBankAccount, type RsBankTransaction } from '@/lib/rs/types'
import { supabase, isDemoMode } from '@/lib/supabase/client'
import { BankImportDialog } from './BankImportDialog'
import { MonthPicker } from './MonthPicker'

export function BankTransactionsPage() {
  const writable = useCanWrite()
  const [params, setParams] = useSearchParams()
  const accountId = params.get('account') ?? ''
  const [accounts, setAccounts] = useState<RsBankAccount[]>([])
  const [rows, setRows] = useState<RsBankTransaction[]>([])
  const [month, setMonth] = useState(currentMonth())
  const [type, setType] = useState('')
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [addOpen, setAddOpen] = useState(false)
  const [form, setForm] = useState({ bank_account_id: '', transaction_date: '', transaction_type: 'deposit', amount: '', description: '' })
  const [formError, setFormError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (isDemoMode) { setLoading(false); return }
    setLoading(true)
    try {
      setAccounts(await selectAll<RsBankAccount>('bank_accounts', 'bank_name'))
      let q = supabase.from('bank_transactions').select('*').is('deleted_at', null).gte('transaction_date', `${month}-01`).lte('transaction_date', monthEnd(month))
      if (accountId) q = q.eq('bank_account_id', accountId)
      const { data, error: err } = await q.order('transaction_date')
      if (err) throw new Error(err.message)
      setRows((data || []) as RsBankTransaction[])
      setError(null)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setLoading(false) }
  }, [month, accountId])
  useEffect(() => { void load() }, [load])

  const addManual = async () => {
    if (!form.bank_account_id || !form.transaction_date || toNumber(form.amount) <= 0) { setFormError('口座・日付・金額を入力してください'); return }
    const { error: err } = await supabase.from('bank_transactions').insert({
      bank_account_id: form.bank_account_id, transaction_date: form.transaction_date, transaction_type: form.transaction_type, amount: toNumber(form.amount),
      description: nullableText(form.description), counterparty: nullableText(form.description), match_status: form.transaction_type === 'deposit' ? 'unmatched' : 'ignored',
    })
    if (err) { setFormError(err.message); return }
    setAddOpen(false)
    void load()
  }

  const accountName = (id: string) => { const a = accounts.find((x) => x.id === id); return a ? `${a.bank_name} ${a.branch_name ?? ''}` : '—' }
  const filtered = rows.filter((r) => (!type || r.transaction_type === type) && includesText([r.description, r.counterparty, r.notes], query))
  const dep = filtered.filter((r) => r.transaction_type === 'deposit').reduce((s, r) => s + Number(r.amount), 0)
  const wd = filtered.filter((r) => r.transaction_type === 'withdrawal').reduce((s, r) => s + Number(r.amount), 0)

  const columns: Column<RsBankTransaction>[] = [
    { key: 'date', label: '日付', sortValue: (r) => r.transaction_date, render: (r) => dateJa(r.transaction_date) },
    { key: 'account', label: '口座', sortValue: (r) => accountName(r.bank_account_id), render: (r) => <span className="text-muted-foreground">{accountName(r.bank_account_id)}</span> },
    { key: 'desc', label: '摘要', sortValue: (r) => r.description, render: (r) => r.description || '—' },
    { key: 'dep', label: '入金', align: 'right', sortValue: (r) => (r.transaction_type === 'deposit' ? Number(r.amount) : 0), render: (r) => r.transaction_type === 'deposit' ? <span className="tabular-nums text-blue-700">{yen(r.amount)}</span> : '' },
    { key: 'wd', label: '出金', align: 'right', sortValue: (r) => (r.transaction_type === 'withdrawal' ? Number(r.amount) : 0), render: (r) => r.transaction_type === 'withdrawal' ? <span className="tabular-nums text-red-600">{yen(r.amount)}</span> : '' },
    { key: 'bal', label: '残高', align: 'right', render: (r) => r.balance_after !== null && r.balance_after !== undefined ? yen(r.balance_after) : '' },
    { key: 'match', label: '家賃照合', sortValue: (r) => r.match_status, render: (r) => r.transaction_type === 'deposit' ? <StatusBadge statusMap={MATCH_STATUS_LABELS} status={r.match_status} /> : '' },
    { key: 'actions', label: '', align: 'right', render: (r) => writable && r.match_status !== 'matched' && <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" onClick={async () => { if (confirm('この取引を削除しますか？')) { await softDelete('bank_transactions', r.id); void load() } }}><Trash2 className="h-4 w-4" /></Button> },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="取引管理" description="通帳の入出金を管理します。家賃の照合は「入金管理」で行います"
        actions={writable && <div className="flex gap-2">
          <Button variant="outline" onClick={() => { setForm({ bank_account_id: accountId || accounts[0]?.id || '', transaction_date: new Date().toISOString().slice(0, 10), transaction_type: 'deposit', amount: '', description: '' }); setFormError(null); setAddOpen(true) }}><Plus className="mr-2 h-4 w-4" />手入力</Button>
          <Button onClick={() => setImportOpen(true)}><Upload className="mr-2 h-4 w-4" />通帳データを読み込む</Button>
        </div>} />
      {message && <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</div>}
      <div className="flex flex-wrap items-center gap-2">
        <MonthPicker value={month} onChange={setMonth} />
        <NativeSelect value={accountId} onChange={(v) => setParams(v ? { account: v } : {})} className="w-64">
          <option value="">すべての口座</option>
          {accounts.map((a) => <option key={a.id} value={a.id}>{a.bank_name} {a.branch_name} {a.account_number}</option>)}
        </NativeSelect>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={`${monthJa(month)}の入金`} value={yen(dep)} tone="good" />
        <StatCard label={`${monthJa(month)}の出金`} value={yen(wd)} tone="bad" />
        <StatCard label="差引" value={yen(dep - wd)} />
      </div>
      <Card><CardContent className="space-y-4 p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <SearchBox value={query} onChange={setQuery} placeholder="摘要で検索" />
          <NativeSelect value={type} onChange={setType} className="sm:w-36"><option value="">入出金すべて</option><option value="deposit">入金のみ</option><option value="withdrawal">出金のみ</option></NativeSelect>
        </div>
        {loading ? <PageLoading /> : error ? <PageError message={error} /> : <DataTable rows={filtered} columns={columns} rowKey={(r) => r.id} initialSort={{ key: 'date', dir: 'asc' }} emptyMessage={`${monthJa(month)}の取引はありません`} />}
      </CardContent></Card>
      <BankImportDialog open={importOpen} onOpenChange={setImportOpen} accounts={accounts} onImported={(m) => { setMessage(m); void load() }} />
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent onClose={() => setAddOpen(false)}>
          <DialogHeader><DialogTitle>取引を手入力</DialogTitle></DialogHeader>
          <div className="grid gap-4 py-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><FormError message={formError} /></div>
            <Field label="口座" required className="sm:col-span-2"><NativeSelect value={form.bank_account_id} onChange={(v) => setForm({ ...form, bank_account_id: v })}><option value="">選択してください</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.bank_name} {a.branch_name} {a.account_number}</option>)}</NativeSelect></Field>
            <Field label="日付" required><Input type="date" value={form.transaction_date} onChange={(e) => setForm({ ...form, transaction_date: e.target.value })} /></Field>
            <Field label="入出金"><NativeSelect value={form.transaction_type} onChange={(v) => setForm({ ...form, transaction_type: v })}><option value="deposit">入金</option><option value="withdrawal">出金</option></NativeSelect></Field>
            <Field label="金額（円）" required><Input inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="text-right" /></Field>
            <Field label="摘要（振込名義）"><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setAddOpen(false)}>キャンセル</Button><Button onClick={addManual}>保存</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
