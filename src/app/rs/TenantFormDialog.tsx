import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Field, NativeSelect } from '@/components/shared/Field'
import { FormError } from '@/components/shared/PageState'
import { saveRow, useCompanyId, type Master } from '@/lib/rs/data'
import { nullableNumber, nullableText } from '@/lib/rs/format'
import { TENANT_STATUS_LABELS, type RsTenant } from '@/lib/rs/types'
import { supabase } from '@/lib/supabase/client'

const TEXT_FIELDS = ['full_name', 'full_name_kana', 'payer_name', 'phone', 'email', 'guarantee_company', 'guarantor', 'emergency_contact', 'notes'] as const
const DATE_FIELDS = ['move_in_date', 'contract_end_date', 'move_out_date'] as const
type Form = Record<typeof TEXT_FIELDS[number] | typeof DATE_FIELDS[number] | 'room_id' | 'status' | 'deposit', string>

export function TenantFormDialog({ open, onOpenChange, tenant, master, defaultRoomId, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; tenant: RsTenant | null; master: Master; defaultRoomId?: string; onSaved: () => void
}) {
  const companyId = useCompanyId()
  const [form, setForm] = useState<Form>({} as Form)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    const f = {} as Form
    for (const k of TEXT_FIELDS) f[k] = tenant?.[k] ?? ''
    for (const k of DATE_FIELDS) f[k] = tenant?.[k] ?? ''
    f.room_id = tenant?.room_id ?? defaultRoomId ?? ''
    f.status = tenant?.status ?? 'active'
    f.deposit = tenant?.deposit === null || tenant?.deposit === undefined ? '' : String(tenant.deposit)
    setForm(f)
  }, [open, tenant, defaultRoomId])

  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const submit = async () => {
    if (!form.full_name.trim()) { setError('氏名を入力してください'); return }
    setSaving(true)
    try {
      const status = form.move_out_date ? 'moved_out' : form.status
      await saveRow('tenants', tenant?.id ?? null, {
        company_id: tenant?.company_id ?? companyId,
        room_id: form.room_id || null,
        status,
        deposit: nullableNumber(form.deposit),
        ...Object.fromEntries(TEXT_FIELDS.map((k) => [k, nullableText(form[k])])),
        ...Object.fromEntries(DATE_FIELDS.map((k) => [k, form[k] || null])),
        full_name: form.full_name.trim(),
      })
      if (form.room_id) {
        const othersActive = master.tenants.some((t) => t.room_id === form.room_id && t.status === 'active' && t.id !== tenant?.id)
        const roomStatus = status === 'active' ? 'occupied' : othersActive ? 'occupied' : 'vacant'
        await supabase.from('rooms').update({ status: roomStatus, updated_at: new Date().toISOString() }).eq('id', form.room_id)
      }
      onOpenChange(false)
      onSaved()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const roomOptions = [...master.rooms].sort((a, b) => {
    const pa = master.propertyById.get(a.property_id)?.name ?? ''
    const pb = master.propertyById.get(b.property_id)?.name ?? ''
    return pa.localeCompare(pb, 'ja') || a.room_number.localeCompare(b.room_number, 'ja', { numeric: true })
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onClose={() => onOpenChange(false)} className="max-w-2xl">
        <DialogHeader><DialogTitle>{tenant ? '入居者を編集' : '入居者を追加'}</DialogTitle></DialogHeader>
        <div className="grid gap-4 py-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><FormError message={error} /></div>
          <Field label="氏名・法人名" required><Input value={form.full_name ?? ''} onChange={(e) => set('full_name', e.target.value)} /></Field>
          <Field label="フリガナ"><Input value={form.full_name_kana ?? ''} onChange={(e) => set('full_name_kana', e.target.value)} /></Field>
          <Field label="部屋" className="sm:col-span-2">
            <NativeSelect value={form.room_id ?? ''} onChange={(v) => set('room_id', v)}>
              <option value="">未割当</option>
              {roomOptions.map((r) => <option key={r.id} value={r.id}>{master.propertyById.get(r.property_id)?.name} {r.room_number}</option>)}
            </NativeSelect>
          </Field>
          <Field label="振込名義（通帳の表記・照合に使用）" className="sm:col-span-2"><Input value={form.payer_name ?? ''} onChange={(e) => set('payer_name', e.target.value)} placeholder="例: ヤマダ タロウ" /></Field>
          <Field label="電話番号"><Input value={form.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="メール"><Input value={form.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="入居日"><Input type="date" value={form.move_in_date ?? ''} onChange={(e) => set('move_in_date', e.target.value)} /></Field>
          <Field label="契約満了日"><Input type="date" value={form.contract_end_date ?? ''} onChange={(e) => set('contract_end_date', e.target.value)} /></Field>
          <Field label="保証会社"><Input value={form.guarantee_company ?? ''} onChange={(e) => set('guarantee_company', e.target.value)} /></Field>
          <Field label="連帯保証人"><Input value={form.guarantor ?? ''} onChange={(e) => set('guarantor', e.target.value)} /></Field>
          <Field label="敷金・保証金（円）"><Input inputMode="numeric" value={form.deposit ?? ''} onChange={(e) => set('deposit', e.target.value)} className="text-right" /></Field>
          <Field label="緊急連絡先"><Input value={form.emergency_contact ?? ''} onChange={(e) => set('emergency_contact', e.target.value)} /></Field>
          <Field label="状態">
            <NativeSelect value={form.status ?? 'active'} onChange={(v) => set('status', v)}>
              {Object.entries(TENANT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
            </NativeSelect>
          </Field>
          <Field label="退去日（入力すると退去済になります）"><Input type="date" value={form.move_out_date ?? ''} onChange={(e) => set('move_out_date', e.target.value)} /></Field>
          <Field label="メモ" className="sm:col-span-2"><Textarea value={form.notes ?? ''} onChange={(e) => set('notes', e.target.value)} rows={3} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>キャンセル</Button>
          <Button onClick={submit} disabled={saving}>{saving ? '保存中…' : '保存'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
