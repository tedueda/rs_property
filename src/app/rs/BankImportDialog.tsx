import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, NativeSelect } from '@/components/shared/Field'
import { FormError } from '@/components/shared/PageState'
import { importKey, parseBankFile, type ParsedTx } from '@/lib/rs/bankImport'
import { dateJa, yen } from '@/lib/rs/format'
import type { RsBankAccount } from '@/lib/rs/types'
import { supabase } from '@/lib/supabase/client'

export function BankImportDialog({ open, onOpenChange, accounts, onImported }: { open: boolean; onOpenChange: (o: boolean) => void; accounts: RsBankAccount[]; onImported: (msg: string) => void }) {
  const [accountId, setAccountId] = useState('')
  const [rows, setRows] = useState<ParsedTx[]>([])
  const [fileName, setFileName] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setRows([]); setFileName(''); setError(null)
    setAccountId((a) => a || accounts[0]?.id || '')
  }, [open, accounts])

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    setFileName(file.name)
    try {
      const parsed = await parseBankFile(file)
      if (parsed.length === 0) setError('取引が読み取れませんでした。CSV/Excelの見出し（日付・摘要・入金・出金・残高）を確認してください')
      setRows(parsed)
    } catch (e) {
      setRows([])
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  const save = async () => {
    if (!accountId) { setError('口座を選択してください'); return }
    setSaving(true)
    try {
      const seen = new Map<string, number>()
      const payload = rows.map((r) => {
        const base = importKey(r, 0)
        const seq = seen.get(base) ?? 0
        seen.set(base, seq + 1)
        return {
          bank_account_id: accountId,
          transaction_date: r.transaction_date,
          description: r.description,
          counterparty: r.description,
          amount: r.deposit || r.withdrawal,
          transaction_type: r.deposit ? 'deposit' : 'withdrawal',
          balance_after: r.balance,
          match_status: r.deposit ? 'unmatched' : 'ignored',
          import_key: importKey(r, seq),
        }
      })
      const { data: existing, error: exErr } = await supabase.from('bank_transactions').select('import_key').eq('bank_account_id', accountId).is('deleted_at', null).not('import_key', 'is', null)
      if (exErr) throw new Error(exErr.message)
      const keys = new Set((existing || []).map((e) => e.import_key))
      const fresh = payload.filter((p) => !keys.has(p.import_key))
      if (fresh.length) {
        const { error: insErr } = await supabase.from('bank_transactions').insert(fresh)
        if (insErr) throw new Error(insErr.message)
        const last = [...rows].reverse().find((r) => r.balance !== null)
        if (last) await supabase.from('bank_accounts').update({ balance: last.balance, updated_at: new Date().toISOString() }).eq('id', accountId)
      }
      onOpenChange(false)
      onImported(`${fresh.length}件を取り込みました${payload.length - fresh.length ? `（取込済みの${payload.length - fresh.length}件は除外）` : ''}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const deposits = rows.filter((r) => r.deposit)
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onClose={() => onOpenChange(false)} className="max-w-3xl">
        <DialogHeader><DialogTitle>通帳データを読み込む</DialogTitle></DialogHeader>
        <div className="grid gap-4 py-4">
          <FormError message={error} />
          {accounts.length === 0 && <p className="text-sm text-orange-600">先に「銀行口座管理」で口座を登録してください。</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="口座" required>
              <NativeSelect value={accountId} onChange={setAccountId}>
                {accounts.map((a) => <option key={a.id} value={a.id}>{a.bank_name} {a.branch_name} {a.account_number}</option>)}
              </NativeSelect>
            </Field>
            <Field label="ファイル（ネットバンキングのCSV / Excel）"><Input type="file" accept=".csv,.txt,.xlsx,.xls" onChange={(e) => onFile(e.target.files?.[0])} /></Field>
          </div>
          {rows.length > 0 && (
            <>
              <p className="text-sm">{fileName}: <b>{rows.length}</b>件（入金 {deposits.length}件 {yen(deposits.reduce((s, r) => s + r.deposit, 0))}）</p>
              <div className="max-h-72 overflow-auto rounded border text-sm">
                <table className="w-full">
                  <thead className="sticky top-0 bg-muted"><tr><th className="p-2 text-left">日付</th><th className="p-2 text-left">摘要</th><th className="p-2 text-right">入金</th><th className="p-2 text-right">出金</th><th className="p-2 text-right">残高</th></tr></thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={i} className="border-t">
                        <td className="whitespace-nowrap p-2">{dateJa(r.transaction_date)}</td>
                        <td className="p-2">{r.description}</td>
                        <td className="p-2 text-right text-blue-700">{r.deposit ? yen(r.deposit) : ''}</td>
                        <td className="p-2 text-right text-red-600">{r.withdrawal ? yen(r.withdrawal) : ''}</td>
                        <td className="p-2 text-right">{r.balance !== null ? yen(r.balance) : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>キャンセル</Button>
          <Button onClick={save} disabled={saving || rows.length === 0 || !accountId}>{saving ? '取込中…' : `${rows.length}件を取り込む`}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
