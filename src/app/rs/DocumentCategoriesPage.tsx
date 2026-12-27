import { useCallback, useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/shared/Field'
import { FormError, PageError, PageLoading } from '@/components/shared/PageState'
import { saveRow, selectAll, softDelete, useCanWrite } from '@/lib/rs/data'
import { nullableText } from '@/lib/rs/format'
import type { RsDocumentCategory } from '@/lib/rs/types'
import { supabase } from '@/lib/supabase/client'

export function DocumentCategoriesPage() {
  const writable = useCanWrite()
  const [rows, setRows] = useState<RsDocumentCategory[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<RsDocumentCategory | null>(null)
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ category_name: '', notes: '' })
  const [formError, setFormError] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setRows(await selectAll<RsDocumentCategory>('document_categories', 'sort_order'))
      const { data } = await supabase.from('documents').select('category_id').is('deleted_at', null)
      const c: Record<string, number> = {}
      for (const d of data || []) if (d.category_id) c[d.category_id] = (c[d.category_id] ?? 0) + 1
      setCounts(c)
      setError(null)
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setLoading(false) }
  }, [])
  useEffect(() => { void load() }, [load])

  const submit = async () => {
    if (!form.category_name.trim()) { setFormError('カテゴリ名を入力してください'); return }
    try {
      await saveRow('document_categories', editing?.id ?? null, { category_name: form.category_name.trim(), notes: nullableText(form.notes), sort_order: editing?.sort_order ?? (Math.max(0, ...rows.map((r) => r.sort_order)) + 1) })
      setOpen(false)
      void load()
    } catch (e) { setFormError(e instanceof Error ? e.message : String(e)) }
  }

  const move = async (i: number, dir: -1 | 1) => {
    const a = rows[i], b = rows[i + dir]
    if (!a || !b) return
    await Promise.all([
      supabase.from('document_categories').update({ sort_order: b.sort_order }).eq('id', a.id),
      supabase.from('document_categories').update({ sort_order: a.sort_order }).eq('id', b.id),
    ])
    void load()
  }

  return (
    <div className="space-y-6">
      <PageHeader title="書類カテゴリ" description="書類の分類を設定します"
        actions={writable && <Button onClick={() => { setEditing(null); setForm({ category_name: '', notes: '' }); setFormError(null); setOpen(true) }}><Plus className="mr-2 h-4 w-4" />カテゴリを追加</Button>} />
      <Card><CardContent className="p-0">
        {loading ? <PageLoading /> : error ? <PageError message={error} /> : rows.length === 0 ? <p className="py-10 text-center text-sm text-muted-foreground">カテゴリがありません</p> : (
          <ul className="divide-y">
            {rows.map((r, i) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                {writable && <div className="flex flex-col">
                  <button type="button" className="text-muted-foreground hover:text-foreground disabled:opacity-20" disabled={i === 0} onClick={() => move(i, -1)} aria-label="上へ"><ArrowUp className="h-3.5 w-3.5" /></button>
                  <button type="button" className="text-muted-foreground hover:text-foreground disabled:opacity-20" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label="下へ"><ArrowDown className="h-3.5 w-3.5" /></button>
                </div>}
                <div className="flex-1"><div className="font-medium">{r.category_name}</div>{r.notes && <div className="text-xs text-muted-foreground">{r.notes}</div>}</div>
                <span className="text-sm text-muted-foreground">{counts[r.id] ?? 0}件</span>
                {writable && <>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEditing(r); setForm({ category_name: r.category_name, notes: r.notes ?? '' }); setFormError(null); setOpen(true) }}><Pencil className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive" disabled={(counts[r.id] ?? 0) > 0} title={(counts[r.id] ?? 0) > 0 ? '書類があるカテゴリは削除できません' : undefined} onClick={async () => { if (confirm(`「${r.category_name}」を削除しますか？`)) { await softDelete('document_categories', r.id); void load() } }}><Trash2 className="h-4 w-4" /></Button>
                </>}
              </li>
            ))}
          </ul>
        )}
      </CardContent></Card>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent onClose={() => setOpen(false)}>
          <DialogHeader><DialogTitle>{editing ? 'カテゴリを編集' : 'カテゴリを追加'}</DialogTitle></DialogHeader>
          <div className="grid gap-4 py-4">
            <FormError message={formError} />
            <Field label="カテゴリ名" required><Input value={form.category_name} onChange={(e) => setForm({ ...form, category_name: e.target.value })} /></Field>
            <Field label="説明"><Input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>キャンセル</Button><Button onClick={submit}>保存</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
