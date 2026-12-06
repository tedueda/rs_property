import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/shared/Field'
import { FormError } from '@/components/shared/PageState'
import { saveRow, useCompanyId } from '@/lib/rs/data'
import { nullableText } from '@/lib/rs/format'
import type { RsProperty } from '@/lib/rs/types'

export function PropertyFormDialog({ open, onOpenChange, property, onSaved }: { open: boolean; onOpenChange: (o: boolean) => void; property: RsProperty | null; onSaved: () => void }) {
  const companyId = useCompanyId()
  const [form, setForm] = useState({ name: '', address: '', property_type: '', notes: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setForm({ name: property?.name ?? '', address: property?.address ?? '', property_type: property?.property_type ?? '', notes: property?.notes ?? '' })
  }, [open, property])

  const submit = async () => {
    if (!form.name.trim()) { setError('物件名を入力してください'); return }
    setSaving(true)
    try {
      await saveRow('properties', property?.id ?? null, {
        company_id: property?.company_id ?? companyId,
        name: form.name.trim(),
        address: form.address.trim(),
        property_type: nullableText(form.property_type),
        notes: nullableText(form.notes),
        description: property ? undefined : '',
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
      <DialogContent onClose={() => onOpenChange(false)}>
        <DialogHeader><DialogTitle>{property ? '物件を編集' : '物件を追加'}</DialogTitle></DialogHeader>
        <div className="grid gap-4 py-4">
          <FormError message={error} />
          <Field label="物件名" required><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="例: フォレストヴィラ" /></Field>
          <Field label="住所"><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <Field label="種別"><Input value={form.property_type} onChange={(e) => setForm({ ...form, property_type: e.target.value })} placeholder="マンション / 戸建 / 店舗 など" /></Field>
          <Field label="メモ"><Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={3} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>キャンセル</Button>
          <Button onClick={submit} disabled={saving}>{saving ? '保存中…' : '保存'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
