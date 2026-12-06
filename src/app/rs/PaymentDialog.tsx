import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, NativeSelect } from '@/components/shared/Field'
import { FormError } from '@/components/shared/PageState'
import { applyPayment, chargeBalance } from '@/lib/rs/payments'
import { monthJa, toNumber, yen } from '@/lib/rs/format'
import type { RsCharge } from '@/lib/rs/types'

export function PaymentDialog({ open, onOpenChange, charge, label, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; charge: RsCharge | null; label: string; onSaved: () => void }) {
  const [amount, setAmount] = useState('')
  const [date, setDate] = useState('')
  const [method, setMethod] = useState('bank_transfer')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open || !charge) return
    setError(null)
    setAmount(String(chargeBalance(charge)))
    setDate(new Date().toISOString().slice(0, 10))
    setMethod('bank_transfer')
  }, [open, charge])

  if (!charge) return null
  const submit = async () => {
    const n = toNumber(amount)
    if (n <= 0) { setError('金額を入力してください'); return }
    setSaving(true)
    try {
      await applyPayment(charge, n, date, { method })
      onOpenChange(false)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onClose={() => onOpenChange(false)}>
        <DialogHeader><DialogTitle>入金を記録</DialogTitle></DialogHeader>
        <div className="grid gap-4 py-4">
          <FormError message={error} />
          <p className="text-sm">{label} ／ {monthJa(charge.charge_month)} ／ 残額 <span className="font-bold">{yen(chargeBalance(charge))}</span></p>
          <Field label="入金日"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
          <Field label="金額（円）"><Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} className="text-right tabular-nums" /></Field>
          <Field label="方法">
            <NativeSelect value={method} onChange={setMethod}>
              <option value="bank_transfer">振込</option>
              <option value="cash">現金</option>
              <option value="guarantee">保証会社立替</option>
              <option value="other">その他</option>
            </NativeSelect>
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>キャンセル</Button>
          <Button onClick={submit} disabled={saving}>{saving ? '保存中…' : '記録する'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
