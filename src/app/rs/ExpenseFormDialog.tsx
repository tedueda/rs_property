import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, NativeSelect } from '@/components/shared/Field'
import { FormError } from '@/components/shared/PageState'
import { saveRow, useCompanyId, type Master } from '@/lib/rs/data'
import { nullableText, toNumber } from '@/lib/rs/format'
import { EXPENSE_CATEGORIES, RECURRENCE_LABELS, type RsExpense } from '@/lib/rs/types'

export function ExpenseFormDialog({ open, onOpenChange, expense, master, defaults, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; expense: RsExpense | null; master: Master; defaults?: { property_id?: string; room_id?: string }; onSaved: () => void
}) {
  const companyId = useCompanyId()
  const [form, setForm] = useState({ property_id: '', room_id: '', expense_date: '', category: '修繕費', vendor_name: '', description: '', amount: '', recurrence: 'once', notes: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    const room = defaults?.room_id ? master.roomById.get(defaults.room_id) : undefined
    setForm({
      property_id: expense?.property_id ?? defaults?.property_id ?? room?.property_id ?? '',
      room_id: expense?.room_id ?? defaults?.room_id ?? '',
      expense_date: expense?.expense_date ?? new Date().toISOString().slice(0, 10),
      category: expense?.category ?? '修繕費',
      vendor_name: expense?.vendor_name ?? '',
      description: expense?.description ?? '',
      amount: expense ? String(expense.amount) : '',
      recurrence: expense?.recurrence ?? 'once',
      notes: expense?.notes ?? '',
    })
  }, [open, expense, defaults, master])

  const submit = async () => {
    if (!form.property_id) { setError('物件を選択してください'); return }
    if (!form.expense_date) { setError('日付を入力してください'); return }
    if (toNumber(form.amount) <= 0) { setError('金額を入力してください'); return }
    setSaving(true)
    try {
      await saveRow('property_expenses', expense?.id ?? null, {
        company_id: expense?.company_id ?? companyId,
        property_id: form.property_id,
        room_id: form.room_id || null,
        expense_date: form.expense_date,
        category: form.category,
        vendor_name: nullableText(form.vendor_name),
        description: nullableText(form.description),
        amount: toNumber(form.amount),
        recurrence: form.recurrence,
        notes: nullableText(form.notes),
      })
      onOpenChange(false)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const rooms = master.rooms.filter((r) => r.property_id === form.property_id)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onClose={() => onOpenChange(false)} className="max-w-2xl">
        <DialogHeader><DialogTitle>{expense ? '費用を編集' : '費用を追加'}</DialogTitle></DialogHeader>
        <div className="grid gap-4 py-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><FormError message={error} /></div>
          <Field label="物件" required>
            <NativeSelect value={form.property_id} onChange={(v) => setForm({ ...form, property_id: v, room_id: '' })}>
              <option value="">選択してください</option>
              {master.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="部屋（物件全体なら空欄）">
            <NativeSelect value={form.room_id} onChange={(v) => setForm({ ...form, room_id: v })}>
              <option value="">物件全体</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.room_number}</option>)}
            </NativeSelect>
          </Field>
          <Field label="日付" required><Input type="date" value={form.expense_date} onChange={(e) => setForm({ ...form, expense_date: e.target.value })} /></Field>
          <Field label="区分" required>
            <NativeSelect value={form.category} onChange={(v) => setForm({ ...form, category: v })}>
              {EXPENSE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </NativeSelect>
          </Field>
          <Field label="金額（円）" required><Input inputMode="numeric" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className="text-right tabular-nums" /></Field>
          <Field label="頻度">
            <NativeSelect value={form.recurrence} onChange={(v) => setForm({ ...form, recurrence: v })}>
              {Object.entries(RECURRENCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </NativeSelect>
          </Field>
          <Field label="支払先"><Input value={form.vendor_name} onChange={(e) => setForm({ ...form, vendor_name: e.target.value })} placeholder="例: ○○保険、セコム" /></Field>
          <Field label="内容"><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="例: 給湯器交換" /></Field>
          <Field label="メモ" className="sm:col-span-2"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>キャンセル</Button>
          <Button onClick={submit} disabled={saving}>{saving ? '保存中…' : '保存'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
