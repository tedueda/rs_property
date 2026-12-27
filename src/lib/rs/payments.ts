import { supabase } from '@/lib/supabase/client'
import type { ChargeStatus, RsCharge } from './types'

export function chargeStatus(total: number, paid: number): ChargeStatus {
  if (paid <= 0) return 'unpaid'
  return paid >= total ? 'paid' : 'partial'
}

export function chargeBalance(c: Pick<RsCharge, 'total_amount' | 'paid_amount'>): number {
  return Math.max(0, Number(c.total_amount) - Number(c.paid_amount || 0))
}

export async function applyPayment(charge: RsCharge, amount: number, date: string, opts: { method?: string; payer_name?: string | null; bank_account_id?: string | null; bank_transaction_id?: string | null; notes?: string | null } = {}) {
  const { error: insErr } = await supabase.from('payment_records').insert({
    linked_charge_id: charge.id,
    company_id: charge.company_id,
    tenant_id: charge.tenant_id,
    room_id: charge.room_id,
    payer_name: opts.payer_name ?? null,
    payment_date: date,
    paid_amount: amount,
    payment_method: opts.method ?? 'bank_transfer',
    bank_account_id: opts.bank_account_id ?? null,
    bank_transaction_id: opts.bank_transaction_id ?? null,
    status: 'matched',
    notes: opts.notes ?? null,
  })
  if (insErr) throw new Error(insErr.message)
  const paid = Number(charge.paid_amount || 0) + amount
  const { error: upErr } = await supabase.from('monthly_charges').update({ paid_amount: paid, status: chargeStatus(Number(charge.total_amount), paid), updated_at: new Date().toISOString() }).eq('id', charge.id)
  if (upErr) throw new Error(upErr.message)
  if (opts.bank_transaction_id) {
    await supabase.from('bank_transactions').update({ match_status: 'matched', updated_at: new Date().toISOString() }).eq('id', opts.bank_transaction_id)
  }
}

export async function cancelPayment(paymentId: string) {
  const { data: p, error } = await supabase.from('payment_records').select('*').eq('id', paymentId).single()
  if (error || !p) throw new Error(error?.message ?? '入金が見つかりません')
  if (p.linked_charge_id) {
    const { data: c } = await supabase.from('monthly_charges').select('*').eq('id', p.linked_charge_id).single()
    if (c) {
      const paid = Math.max(0, Number(c.paid_amount || 0) - Number(p.paid_amount))
      await supabase.from('monthly_charges').update({ paid_amount: paid, status: chargeStatus(Number(c.total_amount), paid), updated_at: new Date().toISOString() }).eq('id', c.id)
    }
  }
  if (p.bank_transaction_id) await supabase.from('bank_transactions').update({ match_status: 'unmatched', updated_at: new Date().toISOString() }).eq('id', p.bank_transaction_id)
  const { error: delErr } = await supabase.from('payment_records').delete().eq('id', paymentId)
  if (delErr) throw new Error(delErr.message)
}
