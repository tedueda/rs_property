import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  ClipboardPaste,
  ExternalLink,
  Loader2,
  Plus,
  ScanLine,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Field, NativeSelect } from '@/components/shared/Field'
import { FormError, PageLoading } from '@/components/shared/PageState'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { selectAll, useCanWrite, useCompanyId, useMaster } from '@/lib/rs/data'
import {
  canAutoCommit,
  commitOcrToDatabase,
  filesToOcrImages,
  OCR_DOCUMENT_TYPE_LABELS,
  runAiOcr,
  type AiOcrResult,
  type CommitResult,
  type OcrBankEntry,
  type OcrDocumentType,
  type OcrDocumentTypeHint,
  type OcrExpenseEntry,
  type OcrTenantEntry,
} from '@/lib/rs/aiOcr'
import {
  EXPENSE_CATEGORIES,
  RECURRENCE_LABELS,
  ROOM_STATUS_LABELS,
  type ExpenseRecurrence,
  type RoomStatus,
  type RsBankAccount,
  type RsDocumentCategory,
} from '@/lib/rs/types'

const CONFIDENCE_BADGE: Record<'high' | 'medium' | 'low', { label: string; className: string }> = {
  high: { label: '精度: 高', className: 'bg-green-100 text-green-800 border-green-200' },
  medium: { label: '精度: 中（要確認）', className: 'bg-yellow-100 text-yellow-800 border-yellow-200' },
  low: { label: '精度: 低（要修正）', className: 'bg-red-100 text-red-800 border-red-200' },
}

function emptyTenantEntry(): OcrTenantEntry {
  return {
    selected: true,
    matched_property_id: null,
    property_name: '',
    property_address: '',
    matched_room_id: null,
    room_number: '',
    rent_amount: '',
    management_fee: '',
    water_fee: '',
    parking_fee: '',
    other_fee: '',
    room_status: 'occupied',
    full_name: '',
    full_name_kana: '',
    payer_name: '',
    phone: '',
    email: '',
    birth_date: '',
    move_in_date: '',
    contract_end_date: '',
    guarantee_company: '',
    guarantor: '',
    deposit: '',
    emergency_contact: '',
    notes: '',
  }
}

function emptyExpenseEntry(): OcrExpenseEntry {
  return {
    selected: true,
    matched_property_id: null,
    property_name: '',
    matched_room_id: null,
    room_number: '',
    expense_date: new Date().toISOString().slice(0, 10),
    category: '修繕費',
    vendor_name: '',
    description: '',
    amount: '',
    recurrence: 'once',
    notes: '',
  }
}

function emptyBankEntry(): OcrBankEntry {
  return {
    selected: true,
    transaction_date: new Date().toISOString().slice(0, 10),
    description: '',
    deposit: '',
    withdrawal: '',
    balance: '',
  }
}

export function AiOcrPage() {
  const { master, loading: masterLoading, error: masterError, reload: reloadMaster } = useMaster()
  const companyId = useCompanyId()
  const writable = useCanWrite()

  const [categories, setCategories] = useState<RsDocumentCategory[]>([])
  const [accounts, setAccounts] = useState<RsBankAccount[]>([])
  const [bankAccountId, setBankAccountId] = useState('')

  const [files, setFiles] = useState<File[]>([])
  const [previewImages, setPreviewImages] = useState<string[]>([])
  const [activePage, setActivePage] = useState(0)
  const [dragging, setDragging] = useState(false)

  const [hint, setHint] = useState<OcrDocumentTypeHint>('auto')
  const [saveOriginalDocument, setSaveOriginalDocument] = useState(true)
  const [autoWrite, setAutoWrite] = useState(false)

  const [analyzing, setAnalyzing] = useState(false)
  const [analyzeProgress, setAnalyzeProgress] = useState<{ current: number; total: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [result, setResult] = useState<AiOcrResult | null>(null)
  const [committed, setCommitted] = useState<CommitResult | null>(null)

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    void selectAll<RsDocumentCategory>('document_categories', 'sort_order')
      .then(setCategories)
      .catch(() => setCategories([]))
    void selectAll<RsBankAccount>('bank_accounts', 'bank_name')
      .then((list) => {
        setAccounts(list)
        setBankAccountId((cur) => cur || (list.length === 1 ? list[0].id : ''))
      })
      .catch(() => setAccounts([]))
  }, [])

  const attachFiles = useCallback(async (incoming: File[]) => {
    if (!incoming.length) return
    setError(null)
    setNotice(null)
    setCommitted(null)
    setResult(null)
    try {
      const imgs = await filesToOcrImages(incoming, 20)
      if (!imgs.length) throw new Error('画像を読み込めませんでした')
      setFiles(incoming)
      setPreviewImages(imgs)
      setActivePage(0)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [])

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      const pastedFiles: File[] = []
      const items = e.clipboardData?.items
      if (!items) return
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile()
          if (f && (f.type.startsWith('image/') || f.type === 'application/pdf')) {
            pastedFiles.push(f)
          }
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault()
        void attachFiles(pastedFiles)
      }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [attachFiles])

  const resetAll = () => {
    setFiles([])
    setPreviewImages([])
    setActivePage(0)
    setResult(null)
    setError(null)
    setNotice(null)
    setCommitted(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleAnalyze = async () => {
    if (!writable) {
      setError('閲覧専用ユーザーは AI 読み取りを実行できません。')
      return
    }
    if (previewImages.length === 0) {
      setError('先に画像または PDF ファイルを選択してください。')
      return
    }
    setAnalyzing(true)
    setAnalyzeProgress(null)
    setError(null)
    setNotice(null)
    setCommitted(null)
    try {
      const ocrResult = await runAiOcr({
        images: previewImages,
        hint,
        master,
        categories,
        fallbackTitle: files[0]?.name || 'AI取込書類',
        onProgress: (current, total) => setAnalyzeProgress({ current, total }),
      })
      setResult(ocrResult)

      if (autoWrite) {
        if (canAutoCommit(ocrResult, bankAccountId)) {
          setSaving(true)
          try {
            const summary = await commitOcrToDatabase({
              result: ocrResult,
              master,
              companyId,
              bankAccountId,
              saveOriginalDocument,
              originalFiles: files,
            })
            setCommitted(summary)
            await reloadMaster()
          } finally {
            setSaving(false)
          }
        } else {
          setNotice('自動登録に必要な項目（物件や銀行口座など）が未確定だったため、確認画面を表示しました。選択後に「データベースに書き込む」を押してください。')
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setAnalyzing(false)
      setAnalyzeProgress(null)
    }
  }

  const handleCommit = async () => {
    if (!result) return
    setSaving(true)
    setError(null)
    setNotice(null)
    try {
      const summary = await commitOcrToDatabase({
        result,
        master,
        companyId,
        bankAccountId,
        saveOriginalDocument,
        originalFiles: files,
      })
      setCommitted(summary)
      await reloadMaster()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const updateTenant = (idx: number, patch: Partial<OcrTenantEntry>) => {
    setResult((cur) => {
      if (!cur) return cur
      const next = cur.tenant_entries.map((row, i) => (i === idx ? { ...row, ...patch } : row))
      return { ...cur, tenant_entries: next }
    })
  }

  const updateExpense = (idx: number, patch: Partial<OcrExpenseEntry>) => {
    setResult((cur) => {
      if (!cur) return cur
      const next = cur.expense_entries.map((row, i) => (i === idx ? { ...row, ...patch } : row))
      return { ...cur, expense_entries: next }
    })
  }

  const updateBank = (idx: number, patch: Partial<OcrBankEntry>) => {
    setResult((cur) => {
      if (!cur) return cur
      const next = cur.bank_entries.map((row, i) => (i === idx ? { ...row, ...patch } : row))
      return { ...cur, bank_entries: next }
    })
  }

  if (masterLoading) return <PageLoading />

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI画像取込（OCR）"
        description="契約書・申込書・台帳・領収書・通帳の画像やPDFをAIが読み取り、物件・部屋・入居者・費用・取引データへ直接登録します。"
      >
        {(previewImages.length > 0 || result) && (
          <Button variant="outline" onClick={resetAll} disabled={analyzing || saving}>
            クリア
          </Button>
        )}
      </PageHeader>

      <FormError message={masterError || error} />

      {!writable && (
        <div className="rounded-md border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
          現在のアカウントは閲覧専用です。AI画像取込・データベース書き込みを行うには管理者に権限変更を依頼してください。
        </div>
      )}

      {notice && (
        <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          {notice}
        </div>
      )}

      {committed && (
        <Card className="border-green-300 bg-green-50/70">
          <CardContent className="pt-5">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-green-600" />
              <div className="space-y-2">
                <p className="font-semibold text-green-900">データベースへの書き込みが完了しました</p>
                <ul className="list-disc pl-5 text-sm text-green-800">
                  {committed.messages.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
                {committed.links.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {committed.links.map((l) => (
                      <Link key={l.to} to={l.to}>
                        <Button size="sm" variant="outline" className="bg-white">
                          {l.label}
                          <ExternalLink className="ml-1.5 h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 1: Upload & Options */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ScanLine className="h-4 w-4 text-blue-600" />
            1. 画像・PDFを添付
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragging(true)
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragging(false)
              void attachFiles(Array.from(e.dataTransfer.files))
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
              dragging ? 'border-blue-500 bg-blue-50' : 'border-gray-300 bg-gray-50/50 hover:border-blue-400 hover:bg-blue-50/30'
            }`}
          >
            <Upload className="mb-2 h-8 w-8 text-blue-600" />
            <p className="text-sm font-medium text-gray-800">
              クリックまたはドラッグ＆ドロップでファイルを選択（JPG / PNG / WebP / PDF・最大20ページ）
            </p>
            <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
              <ClipboardPaste className="h-3.5 w-3.5" />
              スクリーンショットをコピーして Ctrl+V（Macは Cmd+V）でそのまま貼り付けもできます
            </p>
            {files.length > 0 && (
              <p className="mt-2 rounded bg-white px-3 py-1 text-xs font-medium text-blue-700 shadow-sm border">
                選択中: {files.map((f) => f.name).join(', ')}（{previewImages.length}ページ）
              </p>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              multiple
              className="hidden"
              onChange={(e) => {
                void attachFiles(Array.from(e.target.files ?? []))
              }}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="書類の種類">
              <NativeSelect value={hint} onChange={(v) => setHint(v as OcrDocumentTypeHint)}>
                <option value="auto">自動判別（おすすめ）</option>
                <option value="tenant_contract">{OCR_DOCUMENT_TYPE_LABELS.tenant_contract}</option>
                <option value="expense">{OCR_DOCUMENT_TYPE_LABELS.expense}</option>
                <option value="bank_statement">{OCR_DOCUMENT_TYPE_LABELS.bank_statement}</option>
                <option value="document_only">{OCR_DOCUMENT_TYPE_LABELS.document_only}</option>
              </NativeSelect>
            </Field>

            {(hint === 'bank_statement' || hint === 'auto') && accounts.length > 0 && (
              <Field label="通帳取込時の対象口座">
                <NativeSelect value={bankAccountId} onChange={setBankAccountId}>
                  {accounts.length > 1 && <option value="">口座を選択してください</option>}
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.bank_name} {a.branch_name} {a.account_number}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            )}

            <div className="flex flex-col justify-end gap-2 pb-1">
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={saveOriginalDocument}
                  onChange={(e) => setSaveOriginalDocument(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300"
                />
                <span>原本ファイルを「書類管理」にも保存する</span>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={autoWrite}
                  onChange={(e) => setAutoWrite(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300"
                />
                <span>読み取り後に確認せずそのままDBへ自動登録する（精度「高」のみ）</span>
              </label>
              {autoWrite && (
                <p className="text-xs text-amber-700">
                  ※ 外部発行の請求書・契約書は金額や日付の誤読・改ざん防止のため、通常は確認画面でのチェックを推奨します。
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Button
              onClick={handleAnalyze}
              disabled={!writable || analyzing || saving || previewImages.length === 0}
              className="gap-2"
            >
              {analyzing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {analyzeProgress
                    ? `AIが読み取り中（${analyzeProgress.current}/${analyzeProgress.total}ページ）…`
                    : 'AIが画像を読み取り中…'}
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  {autoWrite ? 'AIで読み取ってそのままDB登録' : 'AIで内容を読み取る'}
                </>
              )}
            </Button>
            {previewImages.length > 0 && !result && !analyzing && (
              <span className="text-xs text-muted-foreground">
                {previewImages.length}ページを送信します（通常5〜15秒かかります）
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Step 2: Side-by-side Image Preview & Editable Extracted Data */}
      {previewImages.length > 0 && (
        <div className={`grid gap-6 ${result ? 'lg:grid-cols-12' : ''}`}>
          {/* Image Preview */}
          <Card className={result ? 'lg:col-span-5 lg:sticky lg:top-4 lg:self-start' : ''}>
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base">添付プレビュー</CardTitle>
                {previewImages.length > 1 && (
                  <div className="flex items-center gap-1">
                    {previewImages.map((_, idx) => (
                      <Button
                        key={idx}
                        size="sm"
                        variant={activePage === idx ? 'default' : 'outline'}
                        className="h-7 px-2 text-xs"
                        onClick={() => setActivePage(idx)}
                      >
                        P.{idx + 1}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-auto rounded border bg-gray-100 p-2 max-h-[68vh]">
                <img
                  src={previewImages[activePage]}
                  alt={`添付画像 ${activePage + 1}`}
                  className="mx-auto max-w-full rounded object-contain"
                />
              </div>
            </CardContent>
          </Card>

          {/* Extracted Data Editor */}
          {result && (
            <div className="space-y-4 lg:col-span-7">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">2. 読み取り結果の確認・編集</CardTitle>
                    <Badge variant="outline" className={CONFIDENCE_BADGE[result.confidence].className}>
                      {CONFIDENCE_BADGE[result.confidence].label}
                    </Badge>
                  </div>
                  {result.summary && <p className="text-sm text-muted-foreground">{result.summary}</p>}
                </CardHeader>
                <CardContent className="space-y-4">
                  <Field label="登録先テーブル（判別結果）">
                    <NativeSelect
                      value={result.detected_type}
                      onChange={(v) => {
                        const nextType = v as OcrDocumentType
                        setResult((cur) => {
                          if (!cur) return cur
                          return {
                            ...cur,
                            detected_type: nextType,
                            tenant_entries:
                              nextType === 'tenant_contract' && cur.tenant_entries.length === 0
                                ? [emptyTenantEntry()]
                                : cur.tenant_entries,
                            expense_entries:
                              nextType === 'expense' && cur.expense_entries.length === 0
                                ? [emptyExpenseEntry()]
                                : cur.expense_entries,
                            bank_entries:
                              nextType === 'bank_statement' && cur.bank_entries.length === 0
                                ? [emptyBankEntry()]
                                : cur.bank_entries,
                          }
                        })
                      }}
                    >
                      {(Object.entries(OCR_DOCUMENT_TYPE_LABELS) as Array<[OcrDocumentType, string]>).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>

                  {/* Tenant / Contract / Ledger Entries */}
                  {result.detected_type === 'tenant_contract' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold">
                          物件・部屋・入居者データ（{result.tenant_entries.filter((e) => e.selected).length} / {result.tenant_entries.length}件を選択）
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setResult((cur) =>
                              cur ? { ...cur, tenant_entries: [...cur.tenant_entries, emptyTenantEntry()] } : cur,
                            )
                          }
                        >
                          <Plus className="mr-1 h-3.5 w-3.5" />
                          行を追加
                        </Button>
                      </div>

                      {result.tenant_entries.map((entry, idx) => {
                        const roomsForProp =
                          entry.matched_property_id && entry.matched_property_id !== '__new__'
                            ? master.rooms.filter((r) => r.property_id === entry.matched_property_id)
                            : []
                        const isNewProp = !entry.matched_property_id || entry.matched_property_id === '__new__'
                        const isNewRoom = !entry.matched_room_id || entry.matched_room_id === '__new__'
                        return (
                          <div key={idx} className="rounded-lg border bg-white p-4 shadow-sm space-y-3">
                            <div className="flex items-center justify-between border-b pb-2">
                              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                                <input
                                  type="checkbox"
                                  checked={entry.selected}
                                  onChange={(e) => updateTenant(idx, { selected: e.target.checked })}
                                  className="h-4 w-4 rounded border-gray-300"
                                />
                                <span>
                                  データ #{idx + 1}
                                  {entry.full_name ? ` — ${entry.full_name}` : ''}
                                </span>
                              </label>
                              {result.tenant_entries.length > 1 && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 text-red-600"
                                  onClick={() =>
                                    setResult((cur) =>
                                      cur
                                        ? { ...cur, tenant_entries: cur.tenant_entries.filter((_, i) => i !== idx) }
                                        : cur,
                                    )
                                  }
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field label="物件" required>
                                <NativeSelect
                                  value={entry.matched_property_id ?? '__new__'}
                                  onChange={(v) =>
                                    updateTenant(idx, {
                                      matched_property_id: v === '__new__' ? '__new__' : v,
                                      matched_room_id: null,
                                    })
                                  }
                                >
                                  <option value="__new__">＋ 新規物件として作成</option>
                                  {master.properties.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name}
                                    </option>
                                  ))}
                                </NativeSelect>
                              </Field>

                              {isNewProp ? (
                                <Field label="新規物件名" required>
                                  <Input
                                    value={entry.property_name}
                                    onChange={(e) => updateTenant(idx, { property_name: e.target.value })}
                                    placeholder="例: 淀川RS第一"
                                  />
                                </Field>
                              ) : (
                                <Field label="部屋">
                                  <NativeSelect
                                    value={entry.matched_room_id ?? '__new__'}
                                    onChange={(v) =>
                                      updateTenant(idx, {
                                        matched_room_id: v === '__new__' ? '__new__' : v,
                                        room_number:
                                          v !== '__new__'
                                            ? master.roomById.get(v)?.room_number ?? entry.room_number
                                            : entry.room_number,
                                      })
                                    }
                                  >
                                    <option value="__new__">＋ 新規部屋として作成</option>
                                    {roomsForProp.map((r) => (
                                      <option key={r.id} value={r.id}>
                                        {r.room_number}
                                      </option>
                                    ))}
                                  </NativeSelect>
                                </Field>
                              )}

                              {isNewProp && (
                                <Field label="物件住所" className="sm:col-span-2">
                                  <Input
                                    value={entry.property_address}
                                    onChange={(e) => updateTenant(idx, { property_address: e.target.value })}
                                    placeholder="例: 大阪市淀川区…"
                                  />
                                </Field>
                              )}

                              {(isNewProp || isNewRoom) && (
                                <Field label="号室（部屋番号）">
                                  <Input
                                    value={entry.room_number}
                                    onChange={(e) => updateTenant(idx, { room_number: e.target.value })}
                                    placeholder="例: 301"
                                  />
                                </Field>
                              )}

                              <Field label="部屋状態">
                                <NativeSelect
                                  value={entry.room_status}
                                  onChange={(v) => updateTenant(idx, { room_status: v as RoomStatus })}
                                >
                                  {(Object.entries(ROOM_STATUS_LABELS) as Array<[RoomStatus, { label: string }]>).map(
                                    ([k, v]) => (
                                      <option key={k} value={k}>
                                        {v.label}
                                      </option>
                                    ),
                                  )}
                                </NativeSelect>
                              </Field>

                              <Field label="賃料（円）">
                                <Input
                                  inputMode="numeric"
                                  value={entry.rent_amount}
                                  onChange={(e) => updateTenant(idx, { rent_amount: e.target.value })}
                                  className="text-right tabular-nums"
                                />
                              </Field>
                              <Field label="共益費（円）">
                                <Input
                                  inputMode="numeric"
                                  value={entry.management_fee}
                                  onChange={(e) => updateTenant(idx, { management_fee: e.target.value })}
                                  className="text-right tabular-nums"
                                />
                              </Field>
                              <Field label="水道代（円）">
                                <Input
                                  inputMode="numeric"
                                  value={entry.water_fee}
                                  onChange={(e) => updateTenant(idx, { water_fee: e.target.value })}
                                  className="text-right tabular-nums"
                                />
                              </Field>
                              <Field label="駐車場代（円）">
                                <Input
                                  inputMode="numeric"
                                  value={entry.parking_fee}
                                  onChange={(e) => updateTenant(idx, { parking_fee: e.target.value })}
                                  className="text-right tabular-nums"
                                />
                              </Field>

                              <Field label="入居者氏名">
                                <Input
                                  value={entry.full_name}
                                  onChange={(e) => updateTenant(idx, { full_name: e.target.value })}
                                />
                              </Field>
                              <Field label="フリガナ">
                                <Input
                                  value={entry.full_name_kana}
                                  onChange={(e) => updateTenant(idx, { full_name_kana: e.target.value })}
                                />
                              </Field>
                              <Field label="振込名義">
                                <Input
                                  value={entry.payer_name}
                                  onChange={(e) => updateTenant(idx, { payer_name: e.target.value })}
                                />
                              </Field>
                              <Field label="電話番号">
                                <Input
                                  value={entry.phone}
                                  onChange={(e) => updateTenant(idx, { phone: e.target.value })}
                                />
                              </Field>
                              <Field label="入居日・契約開始日">
                                <Input
                                  type="date"
                                  value={entry.move_in_date}
                                  onChange={(e) => updateTenant(idx, { move_in_date: e.target.value })}
                                />
                              </Field>
                              <Field label="契約満了日">
                                <Input
                                  type="date"
                                  value={entry.contract_end_date}
                                  onChange={(e) => updateTenant(idx, { contract_end_date: e.target.value })}
                                />
                              </Field>
                              <Field label="保証会社">
                                <Input
                                  value={entry.guarantee_company}
                                  onChange={(e) => updateTenant(idx, { guarantee_company: e.target.value })}
                                />
                              </Field>
                              <Field label="敷金（円）">
                                <Input
                                  inputMode="numeric"
                                  value={entry.deposit}
                                  onChange={(e) => updateTenant(idx, { deposit: e.target.value })}
                                  className="text-right tabular-nums"
                                />
                              </Field>
                              <Field label="連帯保証人">
                                <Input
                                  value={entry.guarantor}
                                  onChange={(e) => updateTenant(idx, { guarantor: e.target.value })}
                                />
                              </Field>
                              <Field label="緊急連絡先">
                                <Input
                                  value={entry.emergency_contact}
                                  onChange={(e) => updateTenant(idx, { emergency_contact: e.target.value })}
                                />
                              </Field>
                              <Field label="メモ" className="sm:col-span-2">
                                <Input
                                  value={entry.notes}
                                  onChange={(e) => updateTenant(idx, { notes: e.target.value })}
                                />
                              </Field>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* Expense Entries */}
                  {result.detected_type === 'expense' && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold">
                          費用データ（{result.expense_entries.filter((e) => e.selected).length} / {result.expense_entries.length}件を選択）
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setResult((cur) =>
                              cur ? { ...cur, expense_entries: [...cur.expense_entries, emptyExpenseEntry()] } : cur,
                            )
                          }
                        >
                          <Plus className="mr-1 h-3.5 w-3.5" />
                          行を追加
                        </Button>
                      </div>

                      {result.expense_entries.map((entry, idx) => {
                        const roomsForProp =
                          entry.matched_property_id && entry.matched_property_id !== '__new__'
                            ? master.rooms.filter((r) => r.property_id === entry.matched_property_id)
                            : []
                        const isNewProp = entry.matched_property_id === '__new__'
                        return (
                          <div key={idx} className="rounded-lg border bg-white p-4 shadow-sm space-y-3">
                            <div className="flex items-center justify-between border-b pb-2">
                              <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                                <input
                                  type="checkbox"
                                  checked={entry.selected}
                                  onChange={(e) => updateExpense(idx, { selected: e.target.checked })}
                                  className="h-4 w-4 rounded border-gray-300"
                                />
                                <span>
                                  費用 #{idx + 1}
                                  {entry.description ? ` — ${entry.description}` : ''}
                                </span>
                              </label>
                              {result.expense_entries.length > 1 && (
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  className="h-7 w-7 text-red-600"
                                  onClick={() =>
                                    setResult((cur) =>
                                      cur
                                        ? { ...cur, expense_entries: cur.expense_entries.filter((_, i) => i !== idx) }
                                        : cur,
                                    )
                                  }
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              )}
                            </div>

                            <div className="grid gap-3 sm:grid-cols-2">
                              <Field label="物件" required>
                                <NativeSelect
                                  value={entry.matched_property_id ?? ''}
                                  onChange={(v) =>
                                    updateExpense(idx, {
                                      matched_property_id: v || null,
                                      matched_room_id: null,
                                    })
                                  }
                                >
                                  <option value="">選択してください</option>
                                  {master.properties.map((p) => (
                                    <option key={p.id} value={p.id}>
                                      {p.name}
                                    </option>
                                  ))}
                                  <option value="__new__">＋ 新規物件として作成</option>
                                </NativeSelect>
                              </Field>

                              {isNewProp ? (
                                <Field label="新規物件名" required>
                                  <Input
                                    value={entry.property_name}
                                    onChange={(e) => updateExpense(idx, { property_name: e.target.value })}
                                  />
                                </Field>
                              ) : (
                                <Field label="部屋（物件全体なら空欄）">
                                  <NativeSelect
                                    value={entry.matched_room_id ?? ''}
                                    onChange={(v) => updateExpense(idx, { matched_room_id: v || null })}
                                  >
                                    <option value="">物件全体</option>
                                    {roomsForProp.map((r) => (
                                      <option key={r.id} value={r.id}>
                                        {r.room_number}
                                      </option>
                                    ))}
                                  </NativeSelect>
                                </Field>
                              )}

                              <Field label="日付" required>
                                <Input
                                  type="date"
                                  value={entry.expense_date}
                                  onChange={(e) => updateExpense(idx, { expense_date: e.target.value })}
                                />
                              </Field>
                              <Field label="区分" required>
                                <NativeSelect
                                  value={entry.category}
                                  onChange={(v) => updateExpense(idx, { category: v })}
                                >
                                  {EXPENSE_CATEGORIES.map((c) => (
                                    <option key={c} value={c}>
                                      {c}
                                    </option>
                                  ))}
                                </NativeSelect>
                              </Field>
                              <Field label="金額（円）" required>
                                <Input
                                  inputMode="numeric"
                                  value={entry.amount}
                                  onChange={(e) => updateExpense(idx, { amount: e.target.value })}
                                  className="text-right tabular-nums"
                                />
                              </Field>
                              <Field label="頻度">
                                <NativeSelect
                                  value={entry.recurrence}
                                  onChange={(v) => updateExpense(idx, { recurrence: v as ExpenseRecurrence })}
                                >
                                  {(Object.entries(RECURRENCE_LABELS) as Array<[ExpenseRecurrence, string]>).map(
                                    ([k, v]) => (
                                      <option key={k} value={k}>
                                        {v}
                                      </option>
                                    ),
                                  )}
                                </NativeSelect>
                              </Field>
                              <Field label="支払先">
                                <Input
                                  value={entry.vendor_name}
                                  onChange={(e) => updateExpense(idx, { vendor_name: e.target.value })}
                                />
                              </Field>
                              <Field label="内容">
                                <Input
                                  value={entry.description}
                                  onChange={(e) => updateExpense(idx, { description: e.target.value })}
                                />
                              </Field>
                              <Field label="メモ" className="sm:col-span-2">
                                <Input
                                  value={entry.notes}
                                  onChange={(e) => updateExpense(idx, { notes: e.target.value })}
                                />
                              </Field>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* Bank Statement Entries */}
                  {result.detected_type === 'bank_statement' && (
                    <div className="space-y-3">
                      {accounts.length === 0 ? (
                        <div className="rounded border border-orange-200 bg-orange-50 p-3 text-sm text-orange-800">
                          銀行口座が未登録です。先に{' '}
                          <Link to="/bank-accounts" className="font-semibold underline">
                            銀行口座管理
                          </Link>{' '}
                          で口座を登録してください。
                        </div>
                      ) : (
                        <Field label="取り込み先の銀行口座" required>
                          <NativeSelect value={bankAccountId} onChange={setBankAccountId}>
                            {accounts.length > 1 && <option value="">口座を選択してください</option>}
                            {accounts.map((a) => (
                              <option key={a.id} value={a.id}>
                                {a.bank_name} {a.branch_name} {a.account_number}
                              </option>
                            ))}
                          </NativeSelect>
                        </Field>
                      )}

                      <div className="flex items-center justify-between">
                        <p className="text-sm font-semibold">
                          取引明細（{result.bank_entries.filter((e) => e.selected).length} / {result.bank_entries.length}件を選択）
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setResult((cur) =>
                              cur ? { ...cur, bank_entries: [...cur.bank_entries, emptyBankEntry()] } : cur,
                            )
                          }
                        >
                          <Plus className="mr-1 h-3.5 w-3.5" />
                          行を追加
                        </Button>
                      </div>

                      <div className="overflow-x-auto rounded border">
                        <table className="w-full text-sm">
                          <thead className="bg-muted text-xs">
                            <tr>
                              <th className="p-2 text-center w-8">選択</th>
                              <th className="p-2 text-left">日付</th>
                              <th className="p-2 text-left">摘要・振込名義</th>
                              <th className="p-2 text-right">入金</th>
                              <th className="p-2 text-right">出金</th>
                              <th className="p-2 text-right">残高</th>
                              <th className="p-2 w-8" />
                            </tr>
                          </thead>
                          <tbody>
                            {result.bank_entries.map((row, idx) => (
                              <tr key={idx} className="border-t">
                                <td className="p-1.5 text-center">
                                  <input
                                    type="checkbox"
                                    checked={row.selected}
                                    onChange={(e) => updateBank(idx, { selected: e.target.checked })}
                                    className="h-4 w-4 rounded border-gray-300"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <Input
                                    type="date"
                                    value={row.transaction_date}
                                    onChange={(e) => updateBank(idx, { transaction_date: e.target.value })}
                                    className="h-8 w-36 text-xs"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <Input
                                    value={row.description}
                                    onChange={(e) => updateBank(idx, { description: e.target.value })}
                                    className="h-8 min-w-[140px] text-xs"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <Input
                                    inputMode="numeric"
                                    value={row.deposit}
                                    onChange={(e) => updateBank(idx, { deposit: e.target.value })}
                                    className="h-8 w-24 text-right text-xs tabular-nums"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <Input
                                    inputMode="numeric"
                                    value={row.withdrawal}
                                    onChange={(e) => updateBank(idx, { withdrawal: e.target.value })}
                                    className="h-8 w-24 text-right text-xs tabular-nums"
                                  />
                                </td>
                                <td className="p-1.5">
                                  <Input
                                    inputMode="numeric"
                                    value={row.balance}
                                    onChange={(e) => updateBank(idx, { balance: e.target.value })}
                                    className="h-8 w-24 text-right text-xs tabular-nums"
                                  />
                                </td>
                                <td className="p-1.5 text-center">
                                  <Button
                                    size="icon"
                                    variant="ghost"
                                    className="h-7 w-7 text-red-600"
                                    onClick={() =>
                                      setResult((cur) =>
                                        cur
                                          ? { ...cur, bank_entries: cur.bank_entries.filter((_, i) => i !== idx) }
                                          : cur,
                                      )
                                    }
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Original Document Metadata */}
                  {(saveOriginalDocument || result.detected_type === 'document_only') && (
                    <div className="rounded-lg border bg-gray-50/70 p-4 space-y-3">
                      <p className="text-sm font-semibold">書類管理への保存情報</p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field label="書類名">
                          <Input
                            value={result.document_meta.title}
                            onChange={(e) =>
                              setResult((cur) =>
                                cur
                                  ? { ...cur, document_meta: { ...cur.document_meta, title: e.target.value } }
                                  : cur,
                              )
                            }
                          />
                        </Field>
                        <Field label="書類カテゴリ">
                          <NativeSelect
                            value={result.document_meta.matched_category_id ?? ''}
                            onChange={(v) =>
                              setResult((cur) =>
                                cur
                                  ? { ...cur, document_meta: { ...cur.document_meta, matched_category_id: v || null } }
                                  : cur,
                              )
                            }
                          >
                            <option value="">未分類</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.category_name}
                              </option>
                            ))}
                          </NativeSelect>
                        </Field>
                        <Field label="発行日・契約日">
                          <Input
                            type="date"
                            value={result.document_meta.issue_date ?? ''}
                            onChange={(e) =>
                              setResult((cur) =>
                                cur
                                  ? { ...cur, document_meta: { ...cur.document_meta, issue_date: e.target.value || null } }
                                  : cur,
                              )
                            }
                          />
                        </Field>
                        <Field label="有効期限・満了日">
                          <Input
                            type="date"
                            value={result.document_meta.contract_end_date ?? ''}
                            onChange={(e) =>
                              setResult((cur) =>
                                cur
                                  ? {
                                      ...cur,
                                      document_meta: { ...cur.document_meta, contract_end_date: e.target.value || null },
                                    }
                                  : cur,
                              )
                            }
                          />
                        </Field>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
                    <Button variant="outline" onClick={resetAll} disabled={saving}>
                      キャンセル
                    </Button>
                    <Button onClick={handleCommit} disabled={!writable || saving} className="gap-2">
                      {saving ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          データベースへ書き込み中…
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-4 w-4" />
                          データベースに書き込む
                        </>
                      )}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
