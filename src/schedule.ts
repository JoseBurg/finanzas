import {
  addDays, addMonths, balances, budgetCurrency, dayGap, debtSchedule, debtTotals,
  inMonth, journalEffects, monthEnd, monthOf, monthStart, movementCurrency, plannedItems,
} from './finance.ts'
import type { Account, Currency, Finance, Occurrence, Rule } from './model.ts'

export type CalendarFlow = 'payment' | 'income' | 'transfer'
export type CalendarUrgency = 'urgent' | 'soon' | 'later'
export type CalendarSource =
  | { type: 'rule'; rule: Rule; month: string; occurrence?: Occurrence }
  | { type: 'card' | 'debt' | 'loan'; account: Account }

export interface CalendarItem {
  id: string
  date: string
  name: string
  description: string
  amount: number
  currency: Currency
  flow: CalendarFlow
  status: 'pending' | 'done' | 'skipped'
  source: CalendarSource
}

export function calendarUrgency(item: CalendarItem, now: string): CalendarUrgency | undefined {
  if (item.status !== 'pending') return
  const days = dayGap(now, item.date)
  if (days <= 3) return 'urgent'
  if (days <= 7) return 'soon'
  return 'later'
}

export function calendarDays(month: string) {
  const start = monthStart(month)
  const weekday = (new Date(`${start}T12:00:00Z`).getUTCDay() + 6) % 7
  const first = addDays(start, -weekday)
  const length = Math.ceil((weekday + Number(monthEnd(month).slice(-2))) / 7) * 7
  return Array.from({ length }, (_, offset) => addDays(first, offset))
}

interface CardBill {
  date: string
  amount: number
  remaining: number
  estimated: boolean
}

export function cardPaymentsThrough(state: Finance, card: Account, date: string) {
  return state.journal.reduce((total, entry) => entry.kind === 'card_payment' && entry.to === card.id
    && entry.date >= card.opened && entry.date <= date ? total + (entry.received ?? entry.amount) : total, 0)
}

function cardBills(state: Finance, card: Account, now: string): CardBill[] {
  const { cut, due } = card
  if (!cut || !due) return []
  const days = new Map<string, { charges: number; payments: number; close?: boolean }>()
  for (const entry of state.journal) {
    if (entry.date < card.opened || entry.date > now || (entry.from !== card.id && entry.to !== card.id)) continue
    const day = days.get(entry.date) ?? { charges: 0, payments: 0 }
    for (const effect of journalEffects(entry)) {
      if (effect.id !== card.id) continue
      if (effect.delta < 0) day.charges -= effect.delta
      else day.payments += effect.delta
    }
    days.set(entry.date, day)
  }
  const statement = card.cardStatement
  if (statement && statement.date >= card.opened && statement.date <= now && !days.has(statement.date)) {
    days.set(statement.date, { charges: 0, payments: 0 })
  }
  if (!days.size) return []
  const firstEntry = [...days.keys()].sort()[0]
  const firstPeriod = monthOf(firstEntry)
  const dueDate = (closing: string) => inMonth(addMonths(monthOf(closing), due > cut ? 0 : 1), due)
  let period = firstPeriod
  let closing = inMonth(period, cut)
  for (; closing <= now; closing = inMonth(period, cut)) {
    const day = days.get(closing) ?? { charges: 0, payments: 0 }
    if (closing >= firstEntry) days.set(closing, { ...day, close: true })
    period = addMonths(period, 1)
  }

  // Each billed amount is counted once. Payments are assigned from the oldest
  // unpaid statement through the current unbilled balance.
  const bills: CardBill[] = []
  let unbilled = 0
  let oldest = 0
  let used = 0
  let paid = 0
  for (const [date, day] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
    used += day.charges - day.payments
    paid += day.payments
    unbilled += day.charges
    let payment = day.payments
    while (oldest < bills.length && payment > 0) {
      const bill = bills[oldest]
      const applied = Math.min(payment, bill.remaining)
      bill.remaining -= applied
      payment -= applied
      if (bill.remaining === 0) oldest += 1
    }
    unbilled = Math.max(0, unbilled - payment)
    if (day.close && unbilled > 0) {
      bills.push({ date: dueDate(date), amount: unbilled, remaining: unbilled, estimated: false })
      unbilled = 0
    }
    if (statement?.date === date) {
      // Reconcile the current balance at the anchor. Only payments newly recorded
      // for this date or earlier should reduce the reported amount again.
      const currentCut = inMonth(monthOf(date), cut)
      const recentCut = currentCut > date ? inMonth(addMonths(monthOf(date), -1), cut) : currentCut
      const dueOn = dueDate(recentCut)
      const remaining = Math.max(0, Math.min(used, statement.amount + statement.paid - paid))
      const settled = bills.filter(bill => bill.remaining === 0 && (bill.date !== dueOn || !remaining))
      bills.splice(0, bills.length, ...settled)
      oldest = bills.length
      if (remaining) bills.push({ date: dueOn, amount: remaining, remaining, estimated: false })
      unbilled = Math.max(0, used - remaining)
    }
  }
  if (unbilled > 0) {
    bills.push({ date: dueDate(closing), amount: unbilled, remaining: unbilled, estimated: true })
  }
  return bills
}

export function pendingAtCut(state: Finance, card: Account, now: string) {
  return cardBills(state, { ...card, due: card.due ?? card.cut }, now)
    .reduce((total, bill) => total + (bill.estimated ? 0 : bill.remaining), 0)
}

export function calendarItems(state: Finance, month: string, now: string): CalendarItem[] {
  const actual = new Map(state.journal.map(entry => [entry.id, entry]))
  const planned = plannedItems(state, month).filter(({ rule }) => rule.calendar)
  const items = planned.map<CalendarItem>(({ rule, occurrence, date, planned: expected }) => {
    const payment = occurrence?.movement ? actual.get(occurrence.movement) : undefined
    return {
      id: `rule-${rule.id}`, name: rule.name, date,
      description: state.categories.find(category => category.id === rule.category)?.name ?? (
        rule.kind === 'transfer' ? 'Transferencia programada' : rule.kind === 'card_payment' ? 'Pago de tarjeta' : 'Partida fija'
      ),
      amount: payment?.amount ?? expected,
      currency: payment ? movementCurrency(state, payment) : budgetCurrency(state, rule),
      flow: rule.kind === 'income' ? 'income' : rule.kind === 'transfer' ? 'transfer' : 'payment',
      status: payment ? 'done' : occurrence?.skipped ? 'skipped' : 'pending',
      source: { type: 'rule', rule, month, occurrence },
    }
  })

  const nowMonth = monthOf(now)
  const loanBalances = balances(state, month < nowMonth ? monthEnd(month) : now)
  for (const account of state.accounts) {
    if (account.opened > monthEnd(month)) continue
    if (account.kind === 'card' && !planned.some(({ rule }) => rule.kind === 'card_payment' && rule.to === account.id)) {
      for (const bill of cardBills(state, account, now).filter(row => monthOf(row.date) === month)) {
        items.push({
          id: `card-${account.id}-${bill.date}`, date: bill.date, name: account.name,
          description: bill.estimated ? 'Saldo estimado antes del corte' : 'Saldo estimado del corte',
          amount: bill.remaining || bill.amount, currency: account.currency, flow: 'payment',
          status: bill.remaining ? 'pending' : 'done', source: { type: 'card', account },
        })
      }
    }
    if (account.kind === 'debt' && account.opened <= now && !planned.some(({ rule }) => rule.kind === 'debt_payment' && rule.to === account.id)) {
      const debt = debtTotals(state, account, now)
      const count = debt.payments.filter(payment => (payment.principal ?? 0) > 0).length
      const contractual = inMonth(addMonths(monthOf(account.opened), count + 1), Number(account.opened.slice(-2)))
      const next = debtSchedule(account, debt.outstanding, addDays(contractual, -1), count).find(payment => monthOf(payment.date) === month)
      if (next?.payment) {
        items.push({
          id: `debt-${account.id}`, name: account.name, date: next.date, description: 'Cuota estimada',
          amount: next.payment, currency: account.currency, flow: 'payment', status: 'pending', source: { type: 'debt', account },
        })
      }
    }
    if (account.kind === 'loan' && account.due) {
      const date = inMonth(month, account.due)
      if (date < account.opened) continue
      const received = state.journal.filter(m => m.kind === 'loan_receipt' && m.from === account.id && monthOf(m.date) === month && m.date <= now)
        .reduce((sum, m) => sum + (m.interest ?? 0), 0)
      const principal = loanBalances.get(account.id) ?? 0
      const expected = month >= nowMonth && principal > 0
        ? account.monthlyInterest ?? Math.round(principal * (account.monthlyRate ?? 0) / 100) : 0
      const pending = Math.max(0, expected - received)
      if (pending > 0 || received > 0) {
        items.push({
          id: `loan-${account.id}`, name: account.name, date, description: pending ? 'Interés estimado por cobrar' : 'Interés registrado',
          amount: pending || received, currency: account.currency, flow: 'income',
          status: pending ? 'pending' : 'done', source: { type: 'loan', account },
        })
      }
    }
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name, 'es'))
}
