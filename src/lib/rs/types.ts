export const DEFAULT_COMPANY_ID = '00000000-0000-0000-0000-000000000001'

interface Row {
  id: string
  created_at?: string
  updated_at?: string
  deleted_at?: string | null
}

export interface RsProperty extends Row {
  company_id?: string | null
  name: string
  address?: string | null
  property_type?: string | null
  total_units?: number | null
  notes?: string | null
}

export type RoomStatus = 'vacant' | 'occupied' | 'reserved' | 'maintenance'

export interface RsRoom extends Row {
  property_id: string
  room_number: string
  floor?: number | null
  room_type?: string | null
  area_sqm?: number | null
  rent_amount?: number | null
  management_fee?: number | null
  water_fee?: number | null
  parking_fee?: number | null
  other_fee?: number | null
  status: RoomStatus
  notes?: string | null
}

export type TenantStatus = 'active' | 'moved_out'

export interface RsTenant extends Row {
  company_id: string
  room_id?: string | null
  full_name: string
  full_name_kana?: string | null
  payer_name?: string | null
  phone?: string | null
  email?: string | null
  birth_date?: string | null
  move_in_date?: string | null
  move_out_date?: string | null
  contract_end_date?: string | null
  guarantee_company?: string | null
  guarantor?: string | null
  deposit?: number | null
  emergency_contact?: string | null
  status: TenantStatus
  notes?: string | null
}

export type ChargeStatus = 'unpaid' | 'partial' | 'paid'

export interface RsCharge extends Row {
  company_id?: string | null
  property_id?: string | null
  room_id?: string | null
  tenant_id?: string | null
  charge_month: string
  rent_amount?: number | null
  management_fee?: number | null
  other_charges?: number | null
  total_amount: number
  paid_amount: number
  due_date?: string | null
  status: ChargeStatus
  notes?: string | null
}

export interface RsPayment extends Row {
  linked_charge_id?: string | null
  company_id?: string | null
  tenant_id?: string | null
  room_id?: string | null
  bank_account_id?: string | null
  bank_transaction_id?: string | null
  payer_name?: string | null
  payment_date: string
  paid_amount: number
  payment_method?: string | null
  status: string
  notes?: string | null
}

export interface RsBankAccount extends Row {
  company_id?: string | null
  bank_name: string
  branch_name?: string | null
  account_type?: string | null
  account_number?: string | null
  account_holder?: string | null
  balance?: number | null
  notes?: string | null
}

export type MatchStatus = 'unmatched' | 'matched' | 'ignored'

export interface RsBankTransaction extends Row {
  bank_account_id: string
  transaction_date: string
  description?: string | null
  counterparty?: string | null
  amount: number
  balance_after?: number | null
  transaction_type: 'deposit' | 'withdrawal'
  match_status: MatchStatus
  import_key?: string | null
  notes?: string | null
}

export interface RsDocumentCategory extends Row {
  category_name: string
  sort_order: number
  notes?: string | null
}

export interface RsDocument extends Row {
  category_id?: string | null
  title: string
  company_id?: string | null
  property_id?: string | null
  room_id?: string | null
  tenant_id?: string | null
  issue_date?: string | null
  contract_end_date?: string | null
  status: string
  file_path?: string | null
  file_name?: string | null
  notes?: string | null
}

export type ExpenseRecurrence = 'once' | 'monthly' | 'yearly'

export interface RsExpense extends Row {
  company_id?: string | null
  property_id: string
  room_id?: string | null
  expense_date: string
  category: string
  vendor_name?: string | null
  description?: string | null
  amount: number
  recurrence: ExpenseRecurrence
  notes?: string | null
}

export const ROOM_STATUS_LABELS: Record<RoomStatus, { label: string; color: string }> = {
  occupied: { label: '入居中', color: 'bg-blue-100 text-blue-800' },
  vacant: { label: '空室', color: 'bg-green-100 text-green-800' },
  reserved: { label: '申込済', color: 'bg-yellow-100 text-yellow-800' },
  maintenance: { label: '修繕中', color: 'bg-orange-100 text-orange-800' },
}

export const TENANT_STATUS_LABELS: Record<TenantStatus, { label: string; color: string }> = {
  active: { label: '入居中', color: 'bg-blue-100 text-blue-800' },
  moved_out: { label: '退去済', color: 'bg-gray-100 text-gray-700' },
}

export const CHARGE_STATUS_LABELS: Record<ChargeStatus, { label: string; color: string }> = {
  unpaid: { label: '未入金', color: 'bg-red-100 text-red-800' },
  partial: { label: '一部入金', color: 'bg-orange-100 text-orange-800' },
  paid: { label: '入金済', color: 'bg-green-100 text-green-800' },
}

export const MATCH_STATUS_LABELS: Record<MatchStatus, { label: string; color: string }> = {
  unmatched: { label: '未照合', color: 'bg-yellow-100 text-yellow-800' },
  matched: { label: '照合済', color: 'bg-green-100 text-green-800' },
  ignored: { label: '対象外', color: 'bg-gray-100 text-gray-700' },
}

export const EXPENSE_CATEGORIES = ['修繕費', '火災保険', 'セキュリティ', '清掃', '共用部光熱費', '設備点検', '管理委託費', '固定資産税', 'その他'] as const

export const RECURRENCE_LABELS: Record<ExpenseRecurrence, string> = {
  once: '単発',
  monthly: '毎月',
  yearly: '毎年',
}

export const DOCUMENT_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  active: { label: '有効', color: 'bg-green-100 text-green-800' },
  expired: { label: '期限切れ', color: 'bg-red-100 text-red-800' },
  archived: { label: '保管', color: 'bg-gray-100 text-gray-700' },
}
