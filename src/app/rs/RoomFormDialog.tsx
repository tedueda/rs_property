import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect } from '@/components/shared/Field'
import { FormError } from '@/components/shared/PageState'
import { saveRow } from '@/lib/rs/data'
import { nullableNumber, nullableText, yen } from '@/lib/rs/format'
import { ROOM_STATUS_LABELS, type RsProperty, type RsRoom } from '@/lib/rs/types'

const MONEY_FIELDS = [
  ['rent_amount', '賃料'], ['management_fee', '共益費'], ['water_fee', '水道代'], ['parking_fee', '駐車場'], ['other_fee', 'その他'],
] as const

type Form = Record<'property_id' | 'room_number' | 'room_type' | 'area_sqm' | 'status' | 'notes' | typeof MONEY_FIELDS[number][0], string>

const str = (v: number | string | null | undefined) => (v === null || v === undefined ? '' : String(v))

export function RoomFormDialog({ open, onOpenChange, room, properties, defaultPropertyId, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; room: RsRoom | null; properties: RsProperty[]; defaultPropertyId?: string; onSaved: () => void
}) {
  const [form, setForm] = useState<Form>({} as Form)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setForm({
      property_id: room?.property_id ?? defaultPropertyId ?? '',
      room_number: room?.room_number ?? '',
      room_type: room?.room_type ?? '',
      area_sqm: str(room?.area_sqm),
      status: room?.status ?? 'vacant',
      notes: room?.notes ?? '',
      rent_amount: str(room?.rent_amount), management_fee: str(room?.management_fee), water_fee: str(room?.water_fee), parking_fee: str(room?.parking_fee), other_fee: str(room?.other_fee),
    })
  }, [open, room, defaultPropertyId])

  const total = MONEY_FIELDS.reduce((s, [k]) => s + (nullableNumber(form[k] ?? '') ?? 0), 0)

  const submit = async () => {
    if (!form.property_id) { setError('物件を選択してください'); return }
    if (!form.room_number.trim()) { setError('部屋番号を入力してください'); return }
    setSaving(true)
    try {
      await saveRow('rooms', room?.id ?? null, {
        property_id: form.property_id,
        room_number: form.room_number.trim(),
        room_type: nullableText(form.room_type),
        area_sqm: nullableNumber(form.area_sqm),
        status: form.status,
        notes: nullableText(form.notes),
        ...Object.fromEntries(MONEY_FIELDS.map(([k]) => [k, nullableNumber(form[k])])),
      })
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
      <DialogContent onClose={() => onOpenChange(false)} className="max-w-2xl">
        <DialogHeader><DialogTitle>{room ? '部屋を編集' : '部屋を追加'}</DialogTitle></DialogHeader>
        <div className="grid gap-4 py-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><FormError message={error} /></div>
          <Field label="物件" required>
            <NativeSelect value={form.property_id} onChange={(v) => setForm({ ...form, property_id: v })}>
              <option value="">選択してください</option>
              {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="部屋番号" required><Input value={form.room_number} onChange={(e) => setForm({ ...form, room_number: e.target.value })} placeholder="例: 201" /></Field>
          <Field label="間取り"><Input value={form.room_type} onChange={(e) => setForm({ ...form, room_type: e.target.value })} placeholder="例: 1K" /></Field>
          <Field label="面積（㎡）"><Input inputMode="decimal" value={form.area_sqm} onChange={(e) => setForm({ ...form, area_sqm: e.target.value })} /></Field>
          {MONEY_FIELDS.map(([k, label]) => (
            <Field key={k} label={`${label}（円/月）`}><Input inputMode="numeric" value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} className="text-right tabular-nums" /></Field>
          ))}
          <Field label="状態">
            <NativeSelect value={form.status} onChange={(v) => setForm({ ...form, status: v })}>
              {Object.entries(ROOM_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </NativeSelect>
          </Field>
          <div className="flex items-end justify-end text-sm sm:col-span-2">月額合計 <span className="ml-2 text-lg font-bold tabular-nums">{yen(total)}</span></div>
          <Field label="メモ" className="sm:col-span-2"><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>キャンセル</Button>
          <Button onClick={submit} disabled={saving}>{saving ? '保存中…' : '保存'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
