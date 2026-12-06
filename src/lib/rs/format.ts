export function yen(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—'
  return `¥${Math.round(Number(value)).toLocaleString('ja-JP')}`
}

export function dateJa(value: string | null | undefined): string {
  if (!value) return '—'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return value
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`
}

export function monthJa(month: string | null | undefined): string {
  if (!month) return '—'
  const [y, m] = month.split('-')
  return `${y}年${Number(m)}月`
}

export function currentMonth(offset = 0): string {
  const d = new Date()
  d.setDate(1)
  d.setMonth(d.getMonth() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function shiftMonth(month: string, offset: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + offset, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number)
  return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`
}

export function toNumber(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0
  if (typeof value === 'number') return value
  const n = Number(value.replace(/[,，¥￥円\s]/g, '').replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)))
  return Number.isFinite(n) ? n : 0
}

export function nullableNumber(value: string): number | null {
  return value.trim() === '' ? null : toNumber(value)
}

export function nullableText(value: string): string | null {
  return value.trim() === '' ? null : value.trim()
}

export function roomMonthlyTotal(room: { rent_amount?: number | null; management_fee?: number | null; water_fee?: number | null; parking_fee?: number | null; other_fee?: number | null }): number {
  return Number(room.rent_amount || 0) + Number(room.management_fee || 0) + Number(room.water_fee || 0) + Number(room.parking_fee || 0) + Number(room.other_fee || 0)
}

export function includesText(haystack: Array<string | null | undefined>, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/[\s\u3000]+/g, '')
  if (!q) return true
  return haystack.some((h) => (h || '').toLowerCase().replace(/[\s\u3000]+/g, '').includes(q))
}

function csvCell(c: string | number | null | undefined): string {
  if (typeof c === 'number') return String(c)
  const s = String(c ?? '')
  return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
}

export function downloadCsv(filename: string, rows: Array<Array<string | number | null | undefined>>) {
  const body = rows.map((r) => r.map((c) => `"${csvCell(c).replace(/"/g, '""')}"`).join(',')).join('\r\n')
  const blob = new Blob(['\uFEFF' + body], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
