import { useCallback, useEffect, useState } from 'react'
import { KeyRound, Pencil } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DataTable, type Column } from '@/components/shared/DataTable'
import { Field, NativeSelect } from '@/components/shared/Field'
import { FormError, PageError, PageLoading } from '@/components/shared/PageState'
import { useAuth } from '@/hooks/useAuth'
import { dateJa } from '@/lib/rs/format'
import { supabase, isDemoMode } from '@/lib/supabase/client'

interface AppUser { id: string; email: string; full_name: string; role: string; created_at: string }

const ROLES: Record<string, { label: string; description: string }> = {
  super_admin: { label: '管理者', description: 'すべての操作とユーザー権限の変更' },
  president: { label: '社長', description: 'すべての閲覧・編集' },
  accounting_manager: { label: '経理責任者', description: 'すべての閲覧・編集' },
  payment_staff: { label: '担当者', description: '物件・家賃・書類の閲覧・編集' },
  viewer: { label: '閲覧専用', description: '閲覧のみ（登録・編集・削除はできません）' },
}

export function UsersPage() {
  const { user: me } = useAuth()
  const isAdmin = me?.role === 'super_admin' || me?.role === 'accounting_manager'
  const [rows, setRows] = useState<AppUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<AppUser | null>(null)
  const [form, setForm] = useState({ full_name: '', role: '' })
  const [formError, setFormError] = useState<string | null>(null)
  const [pw, setPw] = useState({ next: '', confirm: '' })
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const load = useCallback(async () => {
    if (isDemoMode) { setLoading(false); return }
    const { data, error: err } = await supabase.from('users').select('id,email,full_name,role,created_at').order('created_at')
    setRows((data || []) as AppUser[])
    setError(err?.message ?? null)
    setLoading(false)
  }, [])
  useEffect(() => { void load() }, [load])

  const save = async () => {
    if (!editing) return
    if (!form.full_name.trim()) { setFormError('氏名を入力してください'); return }
    if (editing.id === me?.id && editing.role === 'super_admin' && form.role !== 'super_admin') { setFormError('自分の管理者権限は外せません'); return }
    const { error: err } = await supabase.from('users').update({ full_name: form.full_name.trim(), role: form.role, updated_at: new Date().toISOString() }).eq('id', editing.id)
    if (err) { setFormError(err.message); return }
    setEditing(null)
    void load()
  }

  const changePassword = async () => {
    if (pw.next.length < 8) { setPwMsg({ ok: false, text: 'パスワードは8文字以上にしてください' }); return }
    if (pw.next !== pw.confirm) { setPwMsg({ ok: false, text: '確認用のパスワードが一致しません' }); return }
    const { error: err } = await supabase.auth.updateUser({ password: pw.next })
    setPwMsg(err ? { ok: false, text: err.message } : { ok: true, text: 'パスワードを変更しました' })
    if (!err) setPw({ next: '', confirm: '' })
  }

  const columns: Column<AppUser>[] = [
    { key: 'name', label: '氏名', sortValue: (u) => u.full_name, render: (u) => <span className="font-medium">{u.full_name}{u.id === me?.id && <span className="ml-2 text-xs text-muted-foreground">（自分）</span>}</span> },
    { key: 'email', label: 'メール', sortValue: (u) => u.email, render: (u) => u.email },
    { key: 'role', label: '権限', sortValue: (u) => u.role, render: (u) => <span className="rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-800">{ROLES[u.role]?.label ?? u.role}</span> },
    { key: 'created', label: '登録日', sortValue: (u) => u.created_at, render: (u) => dateJa(u.created_at) },
    { key: 'actions', label: '', align: 'right', render: (u) => isAdmin && <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setEditing(u); setForm({ full_name: u.full_name, role: u.role }); setFormError(null) }}><Pencil className="h-4 w-4" /></Button> },
  ]

  return (
    <div className="space-y-6">
      <PageHeader title="ユーザー設定" description="ログインできるユーザーと権限を管理します" />
      <Card><CardContent className="p-4">
        {loading ? <PageLoading /> : error ? <PageError message={error} /> : <DataTable rows={rows} columns={columns} rowKey={(u) => u.id} initialSort={{ key: 'created', dir: 'asc' }} />}
        <p className="mt-3 text-xs text-muted-foreground">新しいユーザーは Supabase の Authentication から招待してください。招待されたユーザーは「閲覧専用」で登録されるので、ここで権限を変更してください。</p>
      </CardContent></Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">権限の種類</CardTitle></CardHeader>
          <CardContent><dl className="space-y-1 text-sm">{Object.values(ROLES).map((r) => <div key={r.label} className="flex gap-3"><dt className="w-24 shrink-0 font-medium">{r.label}</dt><dd className="text-muted-foreground">{r.description}</dd></div>)}</dl></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><KeyRound className="h-4 w-4" />自分のパスワードを変更</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {pwMsg && <div className={`rounded-md p-2 text-sm ${pwMsg.ok ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700'}`}>{pwMsg.text}</div>}
            <Field label="新しいパスワード（8文字以上）"><Input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
            <Field label="新しいパスワード（確認）"><Input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
            <Button onClick={changePassword} disabled={!pw.next}>変更する</Button>
          </CardContent>
        </Card>
      </div>
      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent onClose={() => setEditing(null)}>
          <DialogHeader><DialogTitle>ユーザーを編集</DialogTitle></DialogHeader>
          <div className="grid gap-4 py-4">
            <FormError message={formError} />
            <p className="text-sm text-muted-foreground">{editing?.email}</p>
            <Field label="氏名" required><Input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} /></Field>
            <Field label="権限"><NativeSelect value={form.role} onChange={(v) => setForm({ ...form, role: v })}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}{!ROLES[form.role] && <option value={form.role}>{form.role}</option>}</NativeSelect></Field>
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setEditing(null)}>キャンセル</Button><Button onClick={save}>保存</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
