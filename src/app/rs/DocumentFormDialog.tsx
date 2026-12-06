import { useEffect, useState } from 'react'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, NativeSelect } from '@/components/shared/Field'
import { FormError } from '@/components/shared/PageState'
import { saveRow, selectAll, useCompanyId, type Master } from '@/lib/rs/data'
import { nullableText } from '@/lib/rs/format'
import type { RsDocument, RsDocumentCategory } from '@/lib/rs/types'
import { supabase } from '@/lib/supabase/client'

export function DocumentFormDialog({ open, onOpenChange, document, master, defaults, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; document: RsDocument | null; master: Master; defaults?: { property_id?: string; room_id?: string; tenant_id?: string }; onSaved: () => void
}) {
  const companyId = useCompanyId()
  const [categories, setCategories] = useState<RsDocumentCategory[]>([])
  const [form, setForm] = useState({ title: '', category_id: '', property_id: '', room_id: '', tenant_id: '', issue_date: '', contract_end_date: '', notes: '' })
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setError(null)
    setFile(null)
    void selectAll<RsDocumentCategory>('document_categories', 'sort_order').then(setCategories).catch(() => setCategories([]))
    const tenant = defaults?.tenant_id ? master.tenantById.get(defaults.tenant_id) : undefined
    const roomId = document?.room_id ?? defaults?.room_id ?? tenant?.room_id ?? ''
    const room = roomId ? master.roomById.get(roomId) : undefined
    setForm({
      title: document?.title ?? '',
      category_id: document?.category_id ?? '',
      property_id: document?.property_id ?? defaults?.property_id ?? room?.property_id ?? '',
      room_id: roomId,
      tenant_id: document?.tenant_id ?? defaults?.tenant_id ?? '',
      issue_date: document?.issue_date ?? '',
      contract_end_date: document?.contract_end_date ?? '',
      notes: document?.notes ?? '',
    })
  }, [open, document, defaults, master])

  const submit = async () => {
    if (!form.title.trim() && !file) { setError('書類名を入力するか、ファイルを選択してください'); return }
    setSaving(true)
    try {
      let file_path = document?.file_path ?? null
      let file_name = document?.file_name ?? null
      if (file) {
        const ext = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')) : ''
        file_path = `${form.property_id || 'common'}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`
        const { error: upErr } = await supabase.storage.from('documents').upload(file_path, file)
        if (upErr) throw new Error(`アップロード失敗: ${upErr.message}`)
        file_name = file.name
      }
      await saveRow('documents', document?.id ?? null, {
        company_id: document?.company_id ?? companyId,
        title: form.title.trim() || file?.name || '',
        category_id: form.category_id || null,
        property_id: form.property_id || null,
        room_id: form.room_id || null,
        tenant_id: form.tenant_id || null,
        issue_date: form.issue_date || null,
        contract_end_date: form.contract_end_date || null,
        notes: nullableText(form.notes),
        status: document?.status ?? 'active',
        file_path, file_name,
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
  const tenants = master.tenants.filter((t) => (form.room_id ? t.room_id === form.room_id : rooms.some((r) => r.id === t.room_id)))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent onClose={() => onOpenChange(false)} className="max-w-2xl">
        <DialogHeader><DialogTitle>{document ? '書類を編集' : '書類を登録'}</DialogTitle></DialogHeader>
        <div className="grid gap-4 py-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><FormError message={error} /></div>
          <Field label={document?.file_name ? `ファイル（現在: ${document.file_name}）` : 'ファイル'} className="sm:col-span-2">
            <Input type="file" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
          <Field label="書類名"><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="例: 賃貸借契約書" /></Field>
          <Field label="カテゴリ">
            <NativeSelect value={form.category_id} onChange={(v) => setForm({ ...form, category_id: v })}>
              <option value="">未分類</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.category_name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="物件">
            <NativeSelect value={form.property_id} onChange={(v) => setForm({ ...form, property_id: v, room_id: '', tenant_id: '' })}>
              <option value="">指定なし</option>
              {master.properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="部屋">
            <NativeSelect value={form.room_id} onChange={(v) => setForm({ ...form, room_id: v, tenant_id: '' })}>
              <option value="">指定なし</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>{r.room_number}</option>)}
            </NativeSelect>
          </Field>
          <Field label="入居者">
            <NativeSelect value={form.tenant_id} onChange={(v) => setForm({ ...form, tenant_id: v })}>
              <option value="">指定なし</option>
              {tenants.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
            </NativeSelect>
          </Field>
          <Field label="発行日・契約日"><Input type="date" value={form.issue_date} onChange={(e) => setForm({ ...form, issue_date: e.target.value })} /></Field>
          <Field label="有効期限・満了日"><Input type="date" value={form.contract_end_date} onChange={(e) => setForm({ ...form, contract_end_date: e.target.value })} /></Field>
          <Field label="メモ"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>キャンセル</Button>
          <Button onClick={submit} disabled={saving}>{saving ? '保存中…' : '保存'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
