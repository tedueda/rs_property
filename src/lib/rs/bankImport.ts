import * as XLSX from 'xlsx'
import { normalizeName, similarityScore } from '@/lib/nameNormalizer'
import { toNumber } from './format'
import type { RsCharge, RsTenant } from './types'

export interface ParsedTx {
  transaction_date: string
  description: string
  deposit: number
  withdrawal: number
  balance: number | null
}

const COLS = {
  date: /^(日付|取引日|年月日|お取引日|勘定日|取扱日|日時)/,
  desc: /(摘要|内容|取引内容|お取引内容|振込依頼人|依頼人|備考|メモ|お取引先)/,
  deposit: /(入金|お預り|お預入|預入|預かり|受入)/,
  withdrawal: /(出金|お引出|お支払|支払|引出|払出)/,
  amount: /^(金額|取引金額)$/,
  balance: /残高/,
}

function parseDate(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null
  if (typeof raw === 'number' && raw > 20000 && raw < 80000) {
    const d = XLSX.SSF.parse_date_code(raw)
    return d ? `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}` : null
  }
  let s = String(raw).trim().replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  const wareki = s.match(/^(R|令和|H|平成)\s*(\d{1,2})[./年-](\d{1,2})[./月-](\d{1,2})/)
  if (wareki) {
    const y = Number(wareki[2]) + (wareki[1].startsWith('R') || wareki[1] === '令和' ? 2018 : 1988)
    s = `${y}-${wareki[3]}-${wareki[4]}`
  }
  const compact = s.match(/^(\d{4})(\d{2})(\d{2})$/)
  if (compact) s = `${compact[1]}-${compact[2]}-${compact[3]}`
  const m = s.match(/^(\d{4})[./年-](\d{1,2})[./月-](\d{1,2})/)
  if (!m) return null
  return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`
}

function rowsToTx(rows: unknown[][]): ParsedTx[] {
  const headerIdx = rows.findIndex((r) => r.some((c) => COLS.date.test(String(c ?? '').trim())) && r.some((c) => COLS.deposit.test(String(c ?? '')) || COLS.amount.test(String(c ?? '').trim())))
  if (headerIdx < 0) throw new Error('見出し行（日付・入金/出金 または 金額）が見つかりません')
  const header = rows[headerIdx].map((c) => String(c ?? '').trim())
  const find = (re: RegExp, exclude?: number[]) => header.findIndex((h, i) => re.test(h) && !(exclude || []).includes(i))
  const iDate = find(COLS.date)
  const iDeposit = find(COLS.deposit)
  const iWithdrawal = find(COLS.withdrawal, [iDeposit])
  const iAmount = find(COLS.amount)
  const iBalance = find(COLS.balance)
  const iDesc = find(COLS.desc, [iDate, iDeposit, iWithdrawal, iBalance])
  const out: ParsedTx[] = []
  for (const r of rows.slice(headerIdx + 1)) {
    const date = parseDate(r[iDate])
    if (!date) continue
    let deposit = iDeposit >= 0 ? toNumber(String(r[iDeposit] ?? '')) : 0
    let withdrawal = iWithdrawal >= 0 ? toNumber(String(r[iWithdrawal] ?? '')) : 0
    if (iDeposit < 0 && iAmount >= 0) {
      const a = toNumber(String(r[iAmount] ?? ''))
      deposit = a > 0 ? a : 0
      withdrawal = a < 0 ? -a : 0
    }
    if (!deposit && !withdrawal) continue
    const desc = iDesc >= 0 ? String(r[iDesc] ?? '').trim() : r.filter((c, i) => i !== iDate && typeof c === 'string' && !/^[\d,¥￥.-]+$/.test(c)).join(' ').trim()
    out.push({ transaction_date: date, description: desc, deposit, withdrawal, balance: iBalance >= 0 && r[iBalance] !== '' && r[iBalance] !== undefined ? toNumber(String(r[iBalance])) : null })
  }
  return out
}

function decodeText(buf: ArrayBuffer): string {
  const utf8 = new TextDecoder('utf-8').decode(buf)
  if (!utf8.includes('\uFFFD')) return utf8.replace(/^\uFEFF/, '')
  return new TextDecoder('shift_jis').decode(buf)
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',' || ch === '\t') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

export async function parseBankFile(file: File): Promise<ParsedTx[]> {
  const buf = await file.arrayBuffer()
  if (/\.(xlsx|xls)$/i.test(file.name)) {
    const wb = XLSX.read(buf, { type: 'array' })
    const ws = wb.Sheets[wb.SheetNames[0]]
    return rowsToTx(XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: '' }))
  }
  return rowsToTx(parseCsv(decodeText(buf)))
}

export function importKey(tx: ParsedTx, seq: number): string {
  return [tx.transaction_date, tx.deposit, tx.withdrawal, tx.balance ?? '', normalizeName(tx.description), seq].join('|')
}

const BANK_NOISE = /^(フリコミ|振込|振替|カ\)|ユ\)|ド\)|ザイ\)|IB|ネツトバンク|テレバン|ATM)+/

export function cleanBankName(desc: string): string {
  return normalizeName(desc).replace(BANK_NOISE, '')
}

export interface MatchSuggestion {
  charge: RsCharge
  score: number
  nameScore: number
  amountMatch: boolean
}

export function nameScore(desc: string, tenant: RsTenant | undefined): number {
  if (!tenant) return 0
  const d = cleanBankName(desc)
  if (!d) return 0
  let best = 0
  for (const n of [tenant.payer_name, tenant.full_name_kana, tenant.full_name]) {
    const t = normalizeName(n ?? '')
    if (!t) continue
    if (d === t || d.includes(t) || (d.length >= 3 && t.includes(d))) return 1
    best = Math.max(best, similarityScore(d, t))
  }
  return best
}

export function suggestCharges(desc: string, amount: number, openCharges: RsCharge[], tenantById: Map<string, RsTenant>): MatchSuggestion[] {
  return openCharges
    .map((c) => {
      const ns = nameScore(desc, tenantById.get(c.tenant_id ?? ''))
      const balance = Number(c.total_amount) - Number(c.paid_amount || 0)
      const amountMatch = balance === amount
      return { charge: c, nameScore: ns, amountMatch, score: ns + (amountMatch ? 0.5 : 0) }
    })
    .filter((s) => s.nameScore >= 0.6 || (s.amountMatch && s.nameScore >= 0.3))
    .sort((a, b) => b.score - a.score || a.charge.charge_month.localeCompare(b.charge.charge_month))
}
