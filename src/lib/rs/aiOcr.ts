import { supabase, isDemoMode } from '@/lib/supabase/client'
import { importKey } from './bankImport'
import { saveRow, type Master } from './data'
import { nullableText } from './format'
import {
  DEFAULT_COMPANY_ID,
  EXPENSE_CATEGORIES,
  type ExpenseRecurrence,
  type RoomStatus,
  type RsDocumentCategory,
  type RsProperty,
  type RsRoom,
  type RsTenant,
} from './types'

export type OcrDocumentType = 'tenant_contract' | 'expense' | 'bank_statement' | 'document_only'
export type OcrDocumentTypeHint = 'auto' | OcrDocumentType

export const OCR_DOCUMENT_TYPE_LABELS: Record<OcrDocumentType, string> = {
  tenant_contract: '契約書・申込書・台帳（物件／部屋／入居者）',
  expense: '請求書・領収書（費用管理）',
  bank_statement: '通帳・振込明細（銀行取引）',
  document_only: '書類ファイルのみ保存',
}

export interface OcrDocumentMeta {
  title: string
  matched_category_id: string | null
  issue_date: string | null
  contract_end_date: string | null
  notes: string | null
}

export interface OcrTenantEntry {
  selected: boolean
  matched_property_id: string | null
  property_name: string
  property_address: string
  matched_room_id: string | null
  room_number: string
  rent_amount: string
  management_fee: string
  water_fee: string
  parking_fee: string
  other_fee: string
  room_status: RoomStatus
  full_name: string
  full_name_kana: string
  payer_name: string
  phone: string
  email: string
  birth_date: string
  move_in_date: string
  contract_end_date: string
  guarantee_company: string
  guarantor: string
  deposit: string
  emergency_contact: string
  notes: string
}

export interface OcrExpenseEntry {
  selected: boolean
  matched_property_id: string | null
  property_name: string
  matched_room_id: string | null
  room_number: string
  expense_date: string
  category: string
  vendor_name: string
  description: string
  amount: string
  recurrence: ExpenseRecurrence
  notes: string
}

export interface OcrBankEntry {
  selected: boolean
  transaction_date: string
  description: string
  deposit: string
  withdrawal: string
  balance: string
}

export interface AiOcrResult {
  detected_type: OcrDocumentType
  confidence: 'high' | 'medium' | 'low'
  summary: string
  document_meta: OcrDocumentMeta
  tenant_entries: OcrTenantEntry[]
  expense_entries: OcrExpenseEntry[]
  bank_entries: OcrBankEntry[]
}

export interface CommitResult {
  messages: string[]
  links: Array<{ label: string; to: string }>
}

const VALID_ROOM_STATUSES: RoomStatus[] = ['occupied', 'vacant', 'reserved', 'maintenance']
const VALID_RECURRENCES: ExpenseRecurrence[] = ['once', 'monthly', 'yearly']
const VALID_DOC_TYPES: OcrDocumentType[] = ['tenant_contract', 'expense', 'bank_statement', 'document_only']

function str(v: unknown): string {
  return typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : ''
}

function numStr(v: unknown): string {
  if (typeof v === 'number' && Number.isFinite(v)) return String(Math.round(v))
  if (typeof v === 'string') {
    const cleaned = v.replace(/[,\s円¥]/g, '')
    if (cleaned && /^-?\d+(\.\d+)?$/.test(cleaned)) return String(Math.round(Number(cleaned)))
  }
  return ''
}

function parseIntOrNull(s: string): number | null {
  const cleaned = s.replace(/[,\s円¥]/g, '').trim()
  if (!cleaned) return null
  const n = Number(cleaned)
  return Number.isFinite(n) ? Math.round(n) : null
}

function parseIntOrZero(s: string): number {
  return parseIntOrNull(s) ?? 0
}

function isoDateOrEmpty(v: unknown): string {
  const s = str(v)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''
}

function normalizeName(s: string): string {
  return s.replace(/[\s\u3000]+/g, '').toLowerCase()
}

async function imageFileToDataUrl(file: File, maxDimension = 2000): Promise<string> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error(`画像を読み込めませんでした: ${file.name}`))
      el.src = objectUrl
    })
    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1))
    const width = Math.max(1, Math.round(img.width * scale))
    const height = Math.max(1, Math.round(img.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas の初期化に失敗しました')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(img, 0, 0, width, height)
    return canvas.toDataURL('image/jpeg', 0.9)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

async function pdfFileToDataUrls(file: File, maxPages: number, maxDimension = 1800): Promise<string[]> {
  const pdfjsLib = await import('pdfjs-dist')
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url,
  ).toString()

  const arrayBuffer = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise
  const pageCount = Math.min(pdf.numPages, maxPages)
  const urls: string[] = []

  for (let i = 1; i <= pageCount; i++) {
    const page = await pdf.getPage(i)
    const baseViewport = page.getViewport({ scale: 1 })
    const scale = Math.min(2.0, maxDimension / Math.max(baseViewport.width, baseViewport.height, 1))
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(viewport.width))
    canvas.height = Math.max(1, Math.round(viewport.height))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('PDF 描画用 Canvas の初期化に失敗しました')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvasContext: ctx, viewport }).promise
    urls.push(canvas.toDataURL('image/jpeg', 0.88))
  }

  return urls
}

export async function filesToOcrImages(files: File[], maxImages = 20): Promise<string[]> {
  const result: string[] = []
  for (const file of files) {
    if (result.length >= maxImages) break
    const remaining = maxImages - result.length
    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
    if (isPdf) {
      const pages = await pdfFileToDataUrls(file, remaining)
      result.push(...pages)
    } else if (file.type.startsWith('image/')) {
      result.push(await imageFileToDataUrl(file))
    } else {
      throw new Error(`対応していないファイル形式です（画像またはPDFを選択してください）: ${file.name}`)
    }
  }
  return result.slice(0, maxImages)
}

function normalizeOcrResponse(
  raw: Record<string, unknown>,
  master: Master,
  categories: RsDocumentCategory[],
  fallbackTitle: string,
): AiOcrResult {
  const catIds = new Set(categories.map((c) => c.id))
  const detectedRaw = str(raw.detected_type) as OcrDocumentType
  const detected_type: OcrDocumentType = VALID_DOC_TYPES.includes(detectedRaw)
    ? detectedRaw
    : 'document_only'

  const confRaw = str(raw.confidence)
  const confidence: 'high' | 'medium' | 'low' =
    confRaw === 'high' || confRaw === 'medium' || confRaw === 'low' ? confRaw : 'medium'

  const metaRaw = (raw.document_meta && typeof raw.document_meta === 'object'
    ? raw.document_meta
    : {}) as Record<string, unknown>
  const matchedCat = str(metaRaw.matched_category_id)

  const document_meta: OcrDocumentMeta = {
    title: str(metaRaw.title) || fallbackTitle,
    matched_category_id: catIds.has(matchedCat) ? matchedCat : null,
    issue_date: isoDateOrEmpty(metaRaw.issue_date) || null,
    contract_end_date: isoDateOrEmpty(metaRaw.contract_end_date) || null,
    notes: str(metaRaw.notes) || null,
  }

  const resolvePropertyId = (idRaw: unknown, nameStr: string): string | null => {
    const id = str(idRaw)
    if (id && master.propertyById.has(id)) return id
    if (nameStr) {
      const norm = normalizeName(nameStr)
      const hit = master.properties.find((p) => normalizeName(p.name) === norm)
      if (hit) return hit.id
    }
    return null
  }

  const resolveRoomId = (idRaw: unknown, propId: string | null, roomNum: string): string | null => {
    if (!propId) return null
    const id = str(idRaw)
    if (id) {
      const room = master.roomById.get(id)
      if (room && room.property_id === propId) return id
    }
    if (roomNum) {
      const norm = normalizeName(roomNum)
      const hit = master.rooms.find((r) => r.property_id === propId && normalizeName(r.room_number) === norm)
      if (hit) return hit.id
    }
    return null
  }

  const rawTenants = Array.isArray(raw.tenant_entries) ? raw.tenant_entries : []
  const tenant_entries: OcrTenantEntry[] = rawTenants
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => {
      const property_name = str(item.property_name)
      const room_number = str(item.room_number)
      const matched_property_id = resolvePropertyId(item.matched_property_id, property_name)
      const matched_room_id = resolveRoomId(item.matched_room_id, matched_property_id, room_number)
      const statusRaw = str(item.room_status) as RoomStatus
      return {
        selected: true,
        matched_property_id,
        property_name: property_name || (matched_property_id ? master.propertyById.get(matched_property_id)?.name ?? '' : ''),
        property_address: str(item.property_address),
        matched_room_id,
        room_number: room_number || (matched_room_id ? master.roomById.get(matched_room_id)?.room_number ?? '' : ''),
        rent_amount: numStr(item.rent_amount),
        management_fee: numStr(item.management_fee),
        water_fee: numStr(item.water_fee),
        parking_fee: numStr(item.parking_fee),
        other_fee: numStr(item.other_fee),
        room_status: VALID_ROOM_STATUSES.includes(statusRaw) ? statusRaw : 'occupied',
        full_name: str(item.full_name),
        full_name_kana: str(item.full_name_kana),
        payer_name: str(item.payer_name),
        phone: str(item.phone),
        email: str(item.email),
        birth_date: isoDateOrEmpty(item.birth_date),
        move_in_date: isoDateOrEmpty(item.move_in_date),
        contract_end_date: isoDateOrEmpty(item.contract_end_date),
        guarantee_company: str(item.guarantee_company),
        guarantor: str(item.guarantor),
        deposit: numStr(item.deposit),
        emergency_contact: str(item.emergency_contact),
        notes: str(item.notes),
      }
    })

  const rawExpenses = Array.isArray(raw.expense_entries) ? raw.expense_entries : []
  const expense_entries: OcrExpenseEntry[] = rawExpenses
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => {
      const property_name = str(item.property_name)
      const room_number = str(item.room_number)
      const matched_property_id = resolvePropertyId(item.matched_property_id, property_name)
      const matched_room_id = resolveRoomId(item.matched_room_id, matched_property_id, room_number)
      const catRaw = str(item.category)
      const category = (EXPENSE_CATEGORIES as readonly string[]).includes(catRaw) ? catRaw : 'その他'
      const recRaw = str(item.recurrence) as ExpenseRecurrence
      return {
        selected: true,
        matched_property_id,
        property_name: property_name || (matched_property_id ? master.propertyById.get(matched_property_id)?.name ?? '' : ''),
        matched_room_id,
        room_number: room_number || (matched_room_id ? master.roomById.get(matched_room_id)?.room_number ?? '' : ''),
        expense_date: isoDateOrEmpty(item.expense_date),
        category,
        vendor_name: str(item.vendor_name),
        description: str(item.description),
        amount: numStr(item.amount),
        recurrence: VALID_RECURRENCES.includes(recRaw) ? recRaw : 'once',
        notes: str(item.notes),
      }
    })

  const rawBank = Array.isArray(raw.bank_entries) ? raw.bank_entries : []
  const bank_entries: OcrBankEntry[] = rawBank
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .map((item) => ({
      selected: true,
      transaction_date: isoDateOrEmpty(item.transaction_date),
      description: str(item.description),
      deposit: numStr(item.deposit),
      withdrawal: numStr(item.withdrawal),
      balance: numStr(item.balance),
    }))
    .filter((b) => b.transaction_date || b.description || b.deposit || b.withdrawal)

  return {
    detected_type,
    confidence,
    summary: str(raw.summary),
    document_meta,
    tenant_entries,
    expense_entries,
    bank_entries,
  }
}

async function invokeAiOcrSingle({
  images,
  hint,
  existing_properties,
  existing_categories,
  master,
  categories,
  fallbackTitle,
}: {
  images: string[]
  hint: OcrDocumentTypeHint
  existing_properties: Array<{ id: string; name: string; rooms: Array<{ id: string; room_number: string }> }>
  existing_categories: Array<{ id: string; category_name: string }>
  master: Master
  categories: RsDocumentCategory[]
  fallbackTitle: string
}): Promise<AiOcrResult> {
  const { data, error } = await supabase.functions.invoke('ai-ocr', {
    body: {
      images,
      document_type_hint: hint,
      existing_properties,
      existing_categories,
    },
  })

  if (error) {
    let detail = error.message
    const ctx = (error as unknown as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      try {
        const body = (await ctx.json()) as { error?: string }
        if (body?.error) detail = body.error
      } catch {
        // keep default message
      }
    }
    throw new Error(detail)
  }

  const payload = data as { result?: Record<string, unknown>; error?: string } | null
  if (payload?.error) throw new Error(payload.error)
  if (!payload?.result || typeof payload.result !== 'object') {
    throw new Error('AI読み取りの結果が空でした。画像を変えてお試しください。')
  }

  return normalizeOcrResponse(payload.result, master, categories, fallbackTitle)
}

function mergeOcrResults(
  results: AiOcrResult[],
  hint: OcrDocumentTypeHint,
  master: Master,
  fallbackTitle: string,
): AiOcrResult {
  let lastTenantProp: { id: string | null; name: string; address: string } | null = null
  const tenant_entries = results.flatMap((r) => r.tenant_entries).map((entry) => {
    if (entry.matched_property_id || entry.property_name.trim()) {
      lastTenantProp = {
        id: entry.matched_property_id,
        name: entry.property_name,
        address: entry.property_address,
      }
      return entry
    }
    if (!lastTenantProp) return entry
    let matched_room_id = entry.matched_room_id
    if (!matched_room_id && lastTenantProp.id && entry.room_number.trim()) {
      const norm = normalizeName(entry.room_number)
      const hit = master.rooms.find(
        (r) => r.property_id === lastTenantProp!.id && normalizeName(r.room_number) === norm,
      )
      if (hit) matched_room_id = hit.id
    }
    return {
      ...entry,
      matched_property_id: lastTenantProp.id,
      property_name: lastTenantProp.name,
      property_address: entry.property_address || lastTenantProp.address,
      matched_room_id,
    }
  })

  let lastExpenseProp: { id: string | null; name: string } | null = null
  const expense_entries = results.flatMap((r) => r.expense_entries).map((entry) => {
    if (entry.matched_property_id || entry.property_name.trim()) {
      lastExpenseProp = { id: entry.matched_property_id, name: entry.property_name }
      return entry
    }
    if (!lastExpenseProp) return entry
    return {
      ...entry,
      matched_property_id: lastExpenseProp.id,
      property_name: lastExpenseProp.name,
    }
  })

  const bank_entries = results.flatMap((r) => r.bank_entries)

  const populatedTypes = [
    tenant_entries.length > 0,
    expense_entries.length > 0,
    bank_entries.length > 0,
  ].filter(Boolean).length
  const hasMixedTypes = populatedTypes > 1

  let detected_type: OcrDocumentType
  if (hint !== 'auto') {
    detected_type = hint
  } else {
    const counts: Array<[OcrDocumentType, number]> = [
      ['tenant_contract', tenant_entries.length],
      ['expense', expense_entries.length],
      ['bank_statement', bank_entries.length],
    ]
    counts.sort((a, b) => b[1] - a[1])
    if (counts[0][1] > 0) {
      detected_type = counts[0][0]
    } else {
      detected_type = results.find((r) => r.detected_type !== 'document_only')?.detected_type ?? 'document_only'
    }
  }

  const rank: Record<AiOcrResult['confidence'], number> = { low: 0, medium: 1, high: 2 }
  let confidence = results.reduce<AiOcrResult['confidence']>(
    (acc, cur) => (rank[cur.confidence] < rank[acc] ? cur.confidence : acc),
    'high',
  )
  if (hasMixedTypes && confidence === 'high') {
    confidence = 'medium'
  }

  const summaries = Array.from(new Set(results.map((r) => r.summary.trim()).filter(Boolean)))
  const baseSummary =
    summaries.length > 0
      ? `全${results.length}ページを読み取りました（${summaries.slice(0, 3).join(' / ')}${summaries.length > 3 ? ' ほか' : ''}）`
      : `全${results.length}ページを読み取りました`
  const summary = hasMixedTypes
    ? `${baseSummary} ※複数種類の書類が混在しているため、確認画面で種類ごとに内容を確認してください。`
    : baseSummary

  const notesList = Array.from(new Set(results.map((r) => (r.document_meta.notes ?? '').trim()).filter(Boolean)))
  const document_meta: OcrDocumentMeta = {
    title: results.find((r) => r.document_meta.title.trim())?.document_meta.title || fallbackTitle,
    matched_category_id: results.find((r) => r.document_meta.matched_category_id)?.document_meta.matched_category_id ?? null,
    issue_date: results.find((r) => r.document_meta.issue_date)?.document_meta.issue_date ?? null,
    contract_end_date: results.find((r) => r.document_meta.contract_end_date)?.document_meta.contract_end_date ?? null,
    notes: notesList.length > 0 ? notesList.join('\n') : null,
  }

  return {
    detected_type,
    confidence,
    summary,
    document_meta,
    tenant_entries,
    expense_entries,
    bank_entries,
  }
}

export async function runAiOcr({
  images,
  hint,
  master,
  categories,
  fallbackTitle,
  onProgress,
}: {
  images: string[]
  hint: OcrDocumentTypeHint
  master: Master
  categories: RsDocumentCategory[]
  fallbackTitle: string
  onProgress?: (current: number, total: number) => void
}): Promise<AiOcrResult> {
  if (isDemoMode) {
    throw new Error('デモモードでは AI 画像読み取りを利用できません。本番環境でログインして実行してください。')
  }

  const existing_properties = master.properties.map((p) => ({
    id: p.id,
    name: p.name,
    rooms: master.rooms
      .filter((r) => r.property_id === p.id)
      .map((r) => ({ id: r.id, room_number: r.room_number })),
  }))

  const existing_categories = categories.map((c) => ({
    id: c.id,
    category_name: c.category_name,
  }))

  if (images.length <= 2) {
    return invokeAiOcrSingle({
      images,
      hint,
      existing_properties,
      existing_categories,
      master,
      categories,
      fallbackTitle,
    })
  }

  const pageResults: AiOcrResult[] = []
  for (let i = 0; i < images.length; i++) {
    onProgress?.(i + 1, images.length)
    try {
      const pageResult = await invokeAiOcrSingle({
        images: [images[i]],
        hint,
        existing_properties,
        existing_categories,
        master,
        categories,
        fallbackTitle,
      })
      pageResults.push(pageResult)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      throw new Error(`${i + 1}/${images.length}ページ目の読み取りに失敗しました: ${msg}`)
    }
  }

  return mergeOcrResults(pageResults, hint, master, fallbackTitle)
}

export function canAutoCommit(result: AiOcrResult, bankAccountId: string): boolean {
  if (result.confidence !== 'high') return false
  if (result.detected_type === 'document_only') return true
  if (result.detected_type === 'tenant_contract') {
    const active = result.tenant_entries.filter((e) => e.selected)
    return active.length > 0 && active.every((e) => !!(e.matched_property_id || e.property_name.trim()))
  }
  if (result.detected_type === 'expense') {
    const active = result.expense_entries.filter((e) => e.selected)
    return (
      active.length > 0 &&
      active.every((e) => !!e.matched_property_id && !!e.expense_date && parseIntOrZero(e.amount) > 0)
    )
  }
  if (result.detected_type === 'bank_statement') {
    const active = result.bank_entries.filter((e) => e.selected)
    return (
      !!bankAccountId &&
      active.length > 0 &&
      active.every((e) => !!e.transaction_date && (parseIntOrZero(e.deposit) > 0 || parseIntOrZero(e.withdrawal) > 0))
    )
  }
  return false
}

export async function commitOcrToDatabase({
  result,
  master,
  companyId,
  bankAccountId,
  saveOriginalDocument,
  originalFiles,
}: {
  result: AiOcrResult
  master: Master
  companyId: string
  bankAccountId: string
  saveOriginalDocument: boolean
  originalFiles: File[]
}): Promise<CommitResult> {
  const effectiveCompanyId = companyId || DEFAULT_COMPANY_ID
  const messages: string[] = []
  const links: Array<{ label: string; to: string }> = []
  const seenLinks = new Set<string>()
  const addLink = (label: string, to: string) => {
    if (!seenLinks.has(to)) {
      seenLinks.add(to)
      links.push({ label, to })
    }
  }

  let primaryPropertyId: string | null = null
  let primaryRoomId: string | null = null
  let primaryTenantId: string | null = null
  const affectedPropertyIds = new Set<string>()
  const affectedRoomIds = new Set<string>()
  const affectedTenantIds = new Set<string>()

  // Local caches so multiple rows in one scan share newly created properties/rooms/tenants
  const localProps = [...master.properties]
  const localRooms = [...master.rooms]
  const localTenants = [...master.tenants]

  const ensureProperty = async (matchedId: string | null, name: string, address: string): Promise<string> => {
    if (matchedId && matchedId !== '__new__') return matchedId
    const trimmed = name.trim()
    if (!trimmed) throw new Error('物件を選択するか、新規物件名を入力してください')
    const existing = localProps.find((p) => normalizeName(p.name) === normalizeName(trimmed))
    if (existing) return existing.id
    const created = (await saveRow('properties', null, {
      company_id: effectiveCompanyId,
      name: trimmed,
      address: nullableText(address),
    })) as RsProperty
    localProps.push(created)
    return created.id
  }

  if (result.detected_type === 'tenant_contract') {
    const selected = result.tenant_entries.filter((e) => e.selected)
    if (selected.length === 0) throw new Error('登録する行を1件以上選択してください')
    for (const entry of selected) {
      const hasExistingProp = !!(entry.matched_property_id && entry.matched_property_id !== '__new__')
      if (!hasExistingProp && !entry.property_name.trim()) {
        throw new Error('物件が未選択かつ新規物件名が空欄の行があります。物件を指定してください。')
      }
    }

    let propsCreated = 0
    let roomsUpserted = 0
    let tenantsUpserted = 0
    const initialPropCount = localProps.length

    for (const entry of selected) {
      const propId = await ensureProperty(entry.matched_property_id, entry.property_name, entry.property_address)
      affectedPropertyIds.add(propId)
      if (!primaryPropertyId) primaryPropertyId = propId

      let roomId: string | null = null
      if (entry.matched_room_id && entry.matched_room_id !== '__new__') {
        const candidate = localRooms.find((r) => r.id === entry.matched_room_id)
        if (candidate && candidate.property_id === propId) roomId = candidate.id
      }
      const roomNum = entry.room_number.trim()

      if (!roomId && roomNum) {
        const hit = localRooms.find((r) => r.property_id === propId && normalizeName(r.room_number) === normalizeName(roomNum))
        if (hit) roomId = hit.id
      }

      if (roomId) {
        const existingRoom = localRooms.find((r) => r.id === roomId)
        const patch: Record<string, unknown> = {
          status: entry.full_name.trim() ? 'occupied' : entry.room_status,
        }
        const rent = parseIntOrNull(entry.rent_amount)
        const mgmt = parseIntOrNull(entry.management_fee)
        const water = parseIntOrNull(entry.water_fee)
        const parking = parseIntOrNull(entry.parking_fee)
        const other = parseIntOrNull(entry.other_fee)
        if (rent !== null) patch.rent_amount = rent
        if (mgmt !== null) patch.management_fee = mgmt
        if (water !== null) patch.water_fee = water
        if (parking !== null) patch.parking_fee = parking
        if (other !== null) patch.other_fee = other
        if (existingRoom) {
          await saveRow('rooms', roomId, patch)
          roomsUpserted++
        }
      } else if (roomNum) {
        const createdRoom = (await saveRow('rooms', null, {
          property_id: propId,
          room_number: roomNum,
          rent_amount: parseIntOrNull(entry.rent_amount),
          management_fee: parseIntOrNull(entry.management_fee),
          water_fee: parseIntOrNull(entry.water_fee),
          parking_fee: parseIntOrNull(entry.parking_fee),
          other_fee: parseIntOrNull(entry.other_fee),
          status: entry.full_name.trim() ? 'occupied' : entry.room_status,
        })) as RsRoom
        localRooms.push(createdRoom)
        roomId = createdRoom.id
        roomsUpserted++
      }

      if (roomId) {
        affectedRoomIds.add(roomId)
        if (!primaryRoomId) primaryRoomId = roomId
      }

      if (entry.full_name.trim()) {
        const entryBirth = nullableText(entry.birth_date)
        const existingTenant = roomId
          ? localTenants.find(
              (t) =>
                t.room_id === roomId &&
                t.status === 'active' &&
                normalizeName(t.full_name) === normalizeName(entry.full_name) &&
                !(t.birth_date && entryBirth && t.birth_date !== entryBirth),
            )
          : undefined

        const tenantPayload: Record<string, unknown> = {
          company_id: existingTenant?.company_id ?? effectiveCompanyId,
          room_id: roomId,
          full_name: entry.full_name.trim(),
          status: 'active',
        }
        const optText: Array<[string, string]> = [
          ['full_name_kana', entry.full_name_kana],
          ['payer_name', entry.payer_name],
          ['phone', entry.phone],
          ['email', entry.email],
          ['birth_date', entry.birth_date],
          ['move_in_date', entry.move_in_date],
          ['contract_end_date', entry.contract_end_date],
          ['guarantee_company', entry.guarantee_company],
          ['guarantor', entry.guarantor],
          ['emergency_contact', entry.emergency_contact],
          ['notes', entry.notes],
        ]
        for (const [k, v] of optText) {
          const val = nullableText(v)
          if (val !== null || !existingTenant) tenantPayload[k] = val
        }
        const dep = parseIntOrNull(entry.deposit)
        if (dep !== null || !existingTenant) tenantPayload.deposit = dep

        const savedTenant = (await saveRow('tenants', existingTenant?.id ?? null, tenantPayload)) as RsTenant
        if (!existingTenant) localTenants.push(savedTenant)
        affectedTenantIds.add(savedTenant.id)
        if (!primaryTenantId) primaryTenantId = savedTenant.id
        tenantsUpserted++
      }
    }

    propsCreated = localProps.length - initialPropCount
    const parts: string[] = []
    if (propsCreated) parts.push(`物件 ${propsCreated}件作成`)
    if (roomsUpserted) parts.push(`部屋 ${roomsUpserted}件反映`)
    if (tenantsUpserted) parts.push(`入居者 ${tenantsUpserted}件反映`)
    messages.push(parts.length ? parts.join(' / ') : '物件情報を確認しました')

    if (primaryPropertyId) addLink('物件詳細を見る', `/properties/${primaryPropertyId}`)
    if (primaryRoomId) addLink('部屋詳細を見る', `/rooms/${primaryRoomId}`)
    if (primaryTenantId) addLink('入居者詳細を見る', `/tenants/${primaryTenantId}`)
  } else if (result.detected_type === 'expense') {
    const selected = result.expense_entries.filter((e) => e.selected)
    if (selected.length === 0) throw new Error('登録する費用を1件以上選択してください')

    // Validate all rows before inserting any so a later invalid row never leaves partial writes
    for (const entry of selected) {
      const amount = parseIntOrZero(entry.amount)
      if (amount <= 0) throw new Error('金額が0円以下の行があります。すべての行の金額を入力してください。')
      if (!entry.expense_date) throw new Error('日付が未入力の行があります。すべての行の日付を入力してください。')
      const hasExistingProp = !!(entry.matched_property_id && entry.matched_property_id !== '__new__')
      if (!hasExistingProp && !entry.property_name.trim()) {
        throw new Error('物件が未選択の行があります。すべての行の物件を指定してください。')
      }
    }

    let count = 0
    for (const entry of selected) {
      const amount = parseIntOrZero(entry.amount)
      const propId = await ensureProperty(entry.matched_property_id, entry.property_name, '')
      affectedPropertyIds.add(propId)
      if (!primaryPropertyId) primaryPropertyId = propId
      let roomId: string | null = null
      if (entry.matched_room_id && entry.matched_room_id !== '__new__') {
        const candidate = localRooms.find((r) => r.id === entry.matched_room_id)
        if (candidate && candidate.property_id === propId) roomId = candidate.id
      }
      if (roomId) {
        affectedRoomIds.add(roomId)
        if (!primaryRoomId) primaryRoomId = roomId
      }

      await saveRow('property_expenses', null, {
        company_id: effectiveCompanyId,
        property_id: propId,
        room_id: roomId,
        expense_date: entry.expense_date,
        category: entry.category || 'その他',
        vendor_name: nullableText(entry.vendor_name),
        description: nullableText(entry.description),
        amount,
        recurrence: entry.recurrence || 'once',
        notes: nullableText(entry.notes),
      })
      count++
    }
    messages.push(`費用を ${count}件登録しました`)
    addLink('費用管理を見る', '/expenses')
    if (primaryPropertyId) addLink('物件詳細を見る', `/properties/${primaryPropertyId}`)
  } else if (result.detected_type === 'bank_statement') {
    if (!bankAccountId) throw new Error('取り込み先の銀行口座を選択してください')
    const selected = result.bank_entries.filter((e) => e.selected)
    if (selected.length === 0) throw new Error('取り込む取引を1件以上選択してください')

    const parsedRows = selected.map((e) => {
      const deposit = parseIntOrZero(e.deposit)
      const withdrawal = parseIntOrZero(e.withdrawal)
      if (!e.transaction_date) throw new Error('取引日が未入力の行があります。日付を入力してください。')
      if (deposit <= 0 && withdrawal <= 0) throw new Error('入金額・出金額がどちらも0円の行があります。')
      return {
        transaction_date: e.transaction_date,
        description: e.description.trim() || '（摘要なし）',
        deposit,
        withdrawal,
        balance: parseIntOrNull(e.balance),
      }
    })

    const seen = new Map<string, number>()
    const payload = parsedRows.map((r) => {
      const base = importKey(r, 0)
      const seq = seen.get(base) ?? 0
      seen.set(base, seq + 1)
      return {
        bank_account_id: bankAccountId,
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

    const { data: existing, error: exErr } = await supabase
      .from('bank_transactions')
      .select('import_key')
      .eq('bank_account_id', bankAccountId)
      .is('deleted_at', null)
      .not('import_key', 'is', null)
    if (exErr) throw new Error(exErr.message)

    const keys = new Set((existing || []).map((e) => e.import_key))
    const fresh = payload.filter((p) => !keys.has(p.import_key))
    if (fresh.length) {
      const { error: insErr } = await supabase.from('bank_transactions').insert(fresh)
      if (insErr) throw new Error(insErr.message)
      const last = [...parsedRows].reverse().find((r) => r.balance !== null)
      if (last) {
        await supabase
          .from('bank_accounts')
          .update({ balance: last.balance, updated_at: new Date().toISOString() })
          .eq('id', bankAccountId)
      }
    }

    const skipped = payload.length - fresh.length
    messages.push(
      `銀行取引を ${fresh.length}件取り込みました${skipped ? `（重複 ${skipped}件は除外）` : ''}`,
    )
    addLink('入金管理（照合）を見る', '/payments')
    addLink('取引管理を見る', '/bank-transactions')
  }

  if (saveOriginalDocument || result.detected_type === 'document_only') {
    const docPropertyId = affectedPropertyIds.size === 1 ? primaryPropertyId : null
    const docRoomId = docPropertyId && affectedRoomIds.size === 1 ? primaryRoomId : null
    const docTenantId = docPropertyId && affectedTenantIds.size === 1 ? primaryTenantId : null
    const filesToSave: Array<File | null> = originalFiles.length > 0 ? originalFiles : [null]
    const baseTitle = result.document_meta.title.trim()
    for (let i = 0; i < filesToSave.length; i++) {
      const f = filesToSave[i]
      let file_path: string | null = null
      let file_name: string | null = null
      if (f) {
        const ext = f.name.includes('.') ? f.name.slice(f.name.lastIndexOf('.')) : ''
        file_path = `${docPropertyId || 'common'}/${Date.now()}_${i}_${Math.random().toString(36).slice(2, 8)}${ext}`
        const { error: upErr } = await supabase.storage.from('documents').upload(file_path, f)
        if (upErr) throw new Error(`原本ファイルの保存に失敗しました: ${upErr.message}`)
        file_name = f.name
      }
      const title =
        filesToSave.length > 1
          ? `${baseTitle || f?.name || 'AI取込書類'} (${i + 1}/${filesToSave.length})`
          : baseTitle || f?.name || 'AI取込書類'
      await saveRow('documents', null, {
        company_id: effectiveCompanyId,
        title,
        category_id: result.document_meta.matched_category_id || null,
        property_id: docPropertyId,
        room_id: docRoomId,
        tenant_id: docTenantId,
        issue_date: result.document_meta.issue_date || null,
        contract_end_date: result.document_meta.contract_end_date || null,
        notes: nullableText(result.document_meta.notes || result.summary),
        status: 'active',
        file_path,
        file_name,
      })
    }
    messages.push(
      filesToSave.length > 1
        ? `原本ファイル ${filesToSave.length}件を「書類管理」に保存しました`
        : '原本ファイルを「書類管理」に保存しました',
    )
    addLink('書類管理を見る', '/documents')
  }

  return { messages, links }
}
