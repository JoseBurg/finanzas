import type { MovementKind } from './model.ts'

export const defaultTransactionTaxRate = 0.20
export const transactionTaxCategory = 'Impuesto a transacciones'

export function supportsTransactionTax(kind: MovementKind) {
  return kind === 'card_payment' || kind === 'debt_payment' || kind === 'transfer'
}

export function validTransactionTaxRate(rate: number) {
  return Number.isFinite(rate) && rate >= 0 && rate <= 100
}

export function transactionTaxAmount(cents: number, rate: number) {
  if (!Number.isSafeInteger(cents) || cents < 0 || !validTransactionTaxRate(rate)) return 0
  return Number((BigInt(cents) * BigInt(Math.round(rate * 100)) + 5000n) / 10000n)
}
