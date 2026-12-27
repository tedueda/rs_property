import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Sparkles, Upload, Undo2, X } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { SearchBox } from '@/components/shared/SearchBox'
import { NativeSelect } from '@/components/shared/Field'
import { StatCard } from '@/components/shared/StatCard'
import { PageError, PageLoading } from '@/components/shared/PageState'
import { selectAll, useCanWrite, useMaster } from '@/lib/rs/data'
import { currentMonth, dateJa, includesText, monthEnd, monthJa, yen } from '@/lib/rs/format'
import { applyPayment, cancelPayment, chargeBalance } from '@/lib/rs/payments'
import { suggestCharges } from '@/lib/rs/bankImport'
import type { RsBankAccount, RsBankTransaction, RsCharge, RsPayment } from '@/lib/rs/types'
import { supabase, isDemoMode } from '@/lib/supabase/client'
import { BankImportDialog } from './BankImportDialog'
import { MonthPicker } from './MonthPicker'

const METHOD_LABELS: Record<string, string> = { bank_transfer: '振込', cash: '現金', guarantee: '保証会社立替', other: 'その他' }

export function PaymentsPage() {
  const writable = useCanWrite()
  const { master, loading: mLoading, error: mError } = useMaster()
  const [accounts, setAccounts] = useState<RsBankAccount[]>([])
  const [txs, setTxs] = useState<RsBankTransaction[]>([])
  const [openCharges, setOpenCharges] = useState<RsCharge[]>([])
  const [payments, setPayments] = useState<RsPayment[]>([])
  const [chargeById, setChargeById] = useState<Map<string, RsCharge>>(new Map())
  const [month, setMonth] = useState(currentMonth())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [importOpen, setImportOpen] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [selection, setSelection] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState('match')

  const load = useCallback(async () => {
    if (isDemoMode) { setLoading(false); return }
    setLoading(true)
    try {
      const [acc, tx, oc, pay] = await Promise.all([
        selectAll<RsBankAccount>('bank_accounts', 'bank_name'),
        supabase.from('bank_transactions').select('*').is('deleted_at', null).eq('transaction_type', 'deposit').eq('match_status', 'unmatched').order('transaction_date'),
        supabase.from('monthly_charges').select('*').is('deleted_at', null).neq('status', 'paid').order('charge_month'),
        supabase.from('payment_records').select('*').gte('payment_date', `${month}-01`).lte('payment_date', monthEnd(month)).order('payment_date', { ascending: false }),
      ])
      for (const r of [tx, oc, pay]) if (r.error) throw new Error(r.error.message)
      const payRows = (pay.data || []) as RsPayment[]
      const linked = [...new Set(payRows.map((p) => p.linked_charge_id).filter((x): x is string => !!x))]
      const lc = linked.length ? await supabase.from('monthly_charges').select('*').in('id', linked) : { data: [] }
      setAccounts(acc)
      setTxs((tx.data || []) as RsBankTransaction[])
      setOpenCharges((oc.data || []) as RsCharge[])
      setPayments(payRows)
      setChargeById(new Map(((lc.data || []) as RsCharge[]).map((c) => [c.id, c])))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [month])
  useEffect(() => { void load() }, [load])

  const chargeLabel = useCallback((c: RsCharge) => {
    const room = master.roomById.get(c.room_id ?? '')
    const prop = master.propertyById.get(c.property_id ?? room?.property_id ?? '')
    return `${master.tenantById.get(c.tenant_id ?? '')?.full_name ?? '—'}（${prop?.name ?? ''} ${room?.room_number ?? ''}）${monthJa(c.charge_month)} 残${yen(chargeBalance(c))}`
  }, [master])

  const suggestions = useMemo(() => new Map(txs.map((t) => [t.id, suggestCharges(t.description || t.counterparty || '', Number(t.amount), openCharges, master.tenantById)])), [txs, openCharges, master])

  useEffect(() => {
    setSelection((sel) => {
      const next = { ...sel }
      for (const t of txs) if (!(t.id in next)) {
        const best = suggestions.get(t.id)?.[0]
        next[t.id] = best && best.nameScore >= 0.8 ? best.charge.id : ''
      }
      return next
    })
  }, [txs, suggestions])

  const confirmMatch = async (tx: RsBankTransaction) => {
    const charge = openCharges.find((c) => c.id === selection[tx.id])
    if (!charge) return
    setBusy(tx.id)
    try {
      await applyPayment(charge, Number(tx.amount), tx.transaction_date, { payer_name: tx.description, bank_account_id: tx.bank_account_id, bank_transaction_id: tx.id })
      await load()
    } catch (e) { setMessage(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }

  const confirmAll = async () => {
    setBusy('all')
    let n = 0
    try {
      const remaining = new Map(openCharges.map((c) => [c.id, { ...c }]))
      for (const tx of txs) {
        const c = remaining.get(selection[tx.id] ?? '')
        if (!c) continue
        await applyPayment(c, Number(tx.amount), tx.transaction_date, { payer_name: tx.description, bank_account_id: tx.bank_account_id, bank_transaction_id: tx.id })
        c.paid_amount = Number(c.paid_amount || 0) + Number(tx.amount)
        n++
      }
      setMessage(`${n}件を照合しました`)
      await load()
    } catch (e) { setMessage(e instanceof Error ? e.message : String(e)) } finally { setBusy(null) }
  }

  const ignore = async (tx: RsBankTransaction) => {
    await supabase.from('bank_transactions').update({ match_status: 'ignored', updated_at: new Date().toISOString() }).eq('id', tx.id)
    await load()
  }

  const accountName = (id?: string | null) => { const a = accounts.find((x) => x.id === id); return a ? `${a.bank_name} ${a.branch_name ?? ''}` : '—' }
  const selectedCount = txs.filter((t) => openCharges.some((c) => c.id === selection[t.id])).length

  const txColumns: Column<RsBankTransaction>[] = [
    { key: 'date', label: '入金日', sortValue: (t) => t.transaction_date, render: (t) => dateJa(t.transaction_date) },
    { key: 'desc', label: '振込名義・摘要', sortValue: (t) => t.description, render: (t) => <div><div className="font-medium">{t.description || '—'}</div><div className="text-xs text-muted-foreground">{accountName(t.bank_account_id)}</div></div> },
    { key: 'amount', label: '金額', align: 'right', sortValue: (t) => Number(t.amount), render: (t) => <span className="font-medium tabular-nums text-blue-700">{yen(t.amount)}</span> },
    { key: 'charge', label: '照合する請求', className: 'min-w-[22rem]', render: (t) => {
      const sug = suggestions.get(t.id) ?? []
      const sel = openCharges.find((c) => c.id === selection[t.id])
      const s = sug.find((x) => x.charge.id === selection[t.id])
      return (
        <div className="space-y-1">
          <NativeSelect value={selection[t.id] ?? ''} onChange={(v) => setSelection({ ...selection, [t.id]: v })} className="h-9">
            <option value="">— 選択してください —</option>
            {sug.length > 0 && <optgroup label="候補">{sug.slice(0, 5).map((x) => <option key={x.charge.id} value={x.charge.id}>{chargeLabel(x.charge)}</option>)}</optgroup>}
            <optgroup label="すべての未入金請求">{openCharges.map((c) => <option key={c.id} value={c.id}>{chargeLabel(c)}</option>)}</optgroup>
          </NativeSelect>
          {sel && <div className="flex items-center gap-1 text-xs">
            {s && <span className="inline-flex items-center gap-0.5 rounded bg-blue-50 px-1.5 py-0.5 text-blue-700"><Sparkles className="h-3 w-3" />名義一致 {Math.round(s.nameScore * 100)}%</span>}
            {Number(t.amount) === chargeBalance(sel) ? <span className="rounded bg-green-50 px-1.5 py-0.5 text-green-700">金額一致</span> : <span className="rounded bg-orange-50 px-1.5 py-0.5 text-orange-700">金額差 {yen(Number(t.amount) - chargeBalance(sel))}</span>}
          </div>}
        </div>
      )
    } },
    { key: 'actions', label: '', align: 'right', render: (t) => writable && (
      <div className="flex justify-end gap-1">
        <Button size="sm" onClick={() => confirmMatch(t)} disabled={!selection[t.id] || !!busy}><Check className="mr-1 h-3.5 w-3.5" />照合</Button>
        <Button size="sm" variant="ghost" onClick={() => ignore(t)} title="家賃以外の入金として除外"><X className="h-3.5 w-3.5" /></Button>
      </div>
    ) },
  ]

  const payColumns: Column<RsPayment>[] = [
    { key: 'date', label: '入金日', sortValue: (p) => p.payment_date, render: (p) => dateJa(p.payment_date) },
    { key: 'tenant', label: '入居者', sortValue: (p) => master.tenantById.get(p.tenant_id ?? '')?.full_name, render: (p) => p.tenant_id ? <Link className="text-blue-700 hover:underline" to={`/tenants/${p.tenant_id}`}>{master.tenantById.get(p.tenant_id)?.full_name ?? '—'}</Link> : (p.payer_name || '—') },
    { key: 'room', label: '物件・部屋', render: (p) => { const r = master.roomById.get(p.room_id ?? ''); return r ? `${master.propertyById.get(r.property_id)?.name ?? ''} ${r.room_number}` : '—' } },
    { key: 'month', label: '対象月', sortValue: (p) => chargeById.get(p.linked_charge_id ?? '')?.charge_month, render: (p) => monthJa(chargeById.get(p.linked_charge_id ?? '')?.charge_month) },
    { key: 'method', label: '方法', render: (p) => METHOD_LABELS[p.payment_method ?? ''] ?? p.payment_method ?? '—' },
    { key: 'payer', label: '振込名義', render: (p) => <span className="text-xs text-muted-foreground">{p.payer_name || '—'}</span> },
    { key: 'amount', label: '金額', align: 'right', sortValue: (p) => Number(p.paid_amount), render: (p) => <span className="tabular-nums">{yen(p.paid_amount)}</span> },
    { key: 'actions', label: '', align: 'right', render: (p) => writable && <Button variant="ghost" size="sm" onClick={async () => { if (window.confirm('この入金の照合を取り消しますか？（通帳の取引は照合待ちに戻ります）')) { await cancelPayment(p.id); await load() } }}><Undo2 className="mr-1 h-3.5 w-3.5" />取消</Button> },
  ]

  const filteredTx = txs.filter((t) => includesText([t.description, t.counterparty], query))
  const filteredPay = payments.filter((p) => includesText([master.tenantById.get(p.tenant_id ?? '')?.full_name, p.payer_name], query))

  if (mError) return <PageError message={mError} />
  return (
    <div className="space-y-6">
      <PageHeader title="入金管理" description="通帳データを読み込み、振込名義と金額で家賃請求と照合します"
        actions={writable && <Button onClick={() => setImportOpen(true)}><Upload className="mr-2 h-4 w-4" />通帳データを読み込む</Button>} />
      {message && <div className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-800">{message}</div>}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="照合待ちの入金" value={`${txs.length}件`} sub={yen(txs.reduce((s, t) => s + Number(t.amount), 0))} tone={txs.length ? 'warn' : 'default'} />
        <StatCard label="未入金の請求" value={`${openCharges.length}件`} sub={yen(openCharges.reduce((s, c) => s + chargeBalance(c), 0))} tone={openCharges.length ? 'bad' : 'default'} />
        <StatCard label={`${monthJa(month)}の入金`} value={yen(payments.reduce((s, p) => s + Number(p.paid_amount), 0))} sub={`${payments.length}件`} tone="good" />
      </div>
      <Card>
        <CardContent className="p-4">
          <Tabs value={tab} onValueChange={setTab}>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <TabsList>
                <TabsTrigger value="match">照合待ち（{txs.length}）</TabsTrigger>
                <TabsTrigger value="history">入金履歴</TabsTrigger>
              </TabsList>
              <div className="flex flex-wrap items-center gap-2">
                <SearchBox value={query} onChange={setQuery} placeholder="名義・入居者名で検索" />
                {tab === 'history' && <MonthPicker value={month} onChange={setMonth} />}
                {tab === 'match' && writable && <Button variant="outline" onClick={confirmAll} disabled={!selectedCount || !!busy}><Check className="mr-1 h-4 w-4" />選択中の{selectedCount}件を照合</Button>}
              </div>
            </div>
            {loading || mLoading ? <PageLoading /> : error ? <PageError message={error} /> : (
              <>
                <TabsContent value="match" className="mt-4">
                  <DataTable rows={filteredTx} columns={txColumns} rowKey={(t) => t.id} initialSort={{ key: 'date', dir: 'asc' }} emptyMessage="照合待ちの入金はありません。通帳データを読み込むとここに表示されます" />
                </TabsContent>
                <TabsContent value="history" className="mt-4">
                  <DataTable rows={filteredPay} columns={payColumns} rowKey={(p) => p.id} initialSort={{ key: 'date', dir: 'desc' }} emptyMessage={`${monthJa(month)}の入金はありません`} />
                </TabsContent>
              </>
            )}
          </Tabs>
        </CardContent>
      </Card>
      <BankImportDialog open={importOpen} onOpenChange={setImportOpen} accounts={accounts} onImported={(m) => { setMessage(m); void load() }} />
    </div>
  )
}
