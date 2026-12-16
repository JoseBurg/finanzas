import { ids } from './model.ts'
import type { Account, CategoryKind, Currency, Finance, Movement, MovementKind, Rule } from './model.ts'

export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santo_Domingo' }).format(new Date())
export const monthOf = (date: string) => date.slice(0, 7)
export const monthStart = (month: string) => `${month}-01`
const dateObject = (date: string) => new Date(`${date}T12:00:00Z`)
export const addDays = (date: string, days: number) => new Date(dateObject(date).getTime() + days * 86400000).toISOString().slice(0, 10)
export const dayGap = (a: string, b: string) => Math.round((dateObject(b).getTime() - dateObject(a).getTime()) / 86400000)
export const addMonths = (month: string, offset: number) => {
  const date = dateObject(monthStart(month))
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}
export const monthEnd = (month: string) => addDays(monthStart(addMonths(month, 1)), -1)
export const inMonth = (month: string, day: number) => `${month}-${String(Math.min(day, Number(monthEnd(month).slice(-2)))).padStart(2, '0')}`
export const monthLabel = (month: string, short = false) => {
  const str = new Intl.DateTimeFormat('es-DO', { month: short ? 'short' : 'long', ...(short ? {} : { year: 'numeric' }), timeZone: 'UTC' })
    .format(dateObject(monthStart(month))).replace('.', '')
  return str[0].toUpperCase() + str.slice(1)
}
export const dayLabel = (date: string) => new Intl.DateTimeFormat('es-DO', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(dateObject(date))
export const money = (value: number, currency: Currency = 'DOP', decimals = 0) =>
  `${value < 0 ? '−' : ''}${currency === 'DOP' ? 'RD$' : 'US$'}\u00a0${new Intl.NumberFormat('es-DO', {
    minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  }).format(Math.abs(value) / 100)}`
export const numberText = (value: number, decimals = 1) => new Intl.NumberFormat('es-DO', { maximumFractionDigits: decimals }).format(value)
export const amount = (value: FormDataEntryValue | null | number | undefined) => Math.round(Number(value ?? 0) * 100)
export const isCash = (a?: Account) => a?.kind === 'bank' || a?.kind === 'yield'
export const isSecurity = (a?: Account) => a?.kind === 'stock' || a?.kind === 'crypto'
export const isValuedAsset = (a?: Account) => isSecurity(a) || a?.kind === 'asset'
export const isLiability = (a?: Account) => a?.kind === 'card' || a?.kind === 'debt'
export const accountFor = (s: Finance, id?: string) => s.accounts.find(a => a.id === id)
export const movementCurrency = (s: Finance, m: Pick<Movement, 'kind' | 'from' | 'to'>): Currency => {
  const source = accountFor(s, m.from)
  const destination = accountFor(s, m.to)
  return (m.kind === 'loan_receipt' ? destination : source ?? destination)?.currency ?? 'DOP'
}
export const rateFor = (s: Finance, date: string) =>
  s.rates.filter(rate => rate.date <= date).reduce<(typeof s.rates)[number] | undefined>(
    (latest, rate) => !latest || latest.date < rate.date ? rate : latest, undefined)?.rate
export const convert = (value: number, from: Currency, to: Currency, rate: number) =>
  from === to || value === 0 ? value : Math.round(from === 'USD' ? value * rate : value / rate)

export function journalEffects(m: Movement): { id?: string; delta: number }[] {
  switch (m.kind) {
    case 'opening':
    case 'income': return [{ id: m.to, delta: m.amount }]
    case 'expense': return [{ id: m.from, delta: -m.amount }]
    case 'transfer':
    case 'loan_issue': return [{ id: m.from, delta: -m.amount }, { id: m.to, delta: m.received ?? m.amount }]
    case 'card_payment': return [{ id: m.from, delta: -m.amount }, { id: m.to, delta: m.received ?? m.amount }]
    case 'debt_payment': return [{ id: m.from, delta: -m.amount }, { id: m.to, delta: m.principal ?? 0 }]
    case 'loan_receipt': return [{ id: m.from, delta: -(m.principal ?? 0) }, { id: m.to, delta: m.amount }]
  }
}

// Liability balances use a negative sign. All assets use a positive sign.
export function balances(s: Finance, cutoff = today()) {
  const result = new Map<string, number>()
  for (const m of s.journal) {
    if (m.date > cutoff) continue
    for (const { id, delta } of journalEffects(m)) {
      if (id) result.set(id, (result.get(id) ?? 0) + delta)
    }
  }
  return result
}

export const quoteFor = (s: Finance, account: string, date = today()) =>
  s.quotes.filter(q => q.account === account && q.date <= date)
    .reduce<(typeof s.quotes)[number] | undefined>((last, q) => !last || last.date < q.date ? q : last, undefined)
const units = (a: Account) => a.kind === 'asset' ? 1 : a.quantity ?? 0
export const positionCost = (a: Account) => Math.round(units(a) * (a.cost ?? 0) * 100)
export const positionValue = (s: Finance, a: Account, cutoff = today()) =>
  a.pension ? pensionSchedule(a, cutoff).balance : Math.round(units(a) * (quoteFor(s, a.id, cutoff)?.price ?? a.cost ?? 0) * 100)

export const pensionBasisPoints = { employee: 287, employer: 710, individual: 840 }
export const pensionCapSources = [
  { from: '2026-02', cap: 46446000, url: 'https://tss.gob.do/tss-informa-nuevos-topes-de-cotizacion-del-regimen-contributivo-del-sdss/' },
  { from: '2025-04', cap: 43349600, url: 'https://tss.gob.do/tesoreria-de-la-seguridad-social-informa-nuevos-topes-de-cotizacion-para-el-regimen-contributivo/' },
  { from: '2024-02', cap: 38705000, url: 'https://tss.gob.do/tss-fija-nuevos-topes-de-cotizacion-del-regimen-contributivo/' },
] as const

export function pensionContribution(salary: number, month: string) {
  const cap = pensionCapSources.find(row => row.from <= month)?.cap
  if (cap === undefined) return
  const base = Math.min(salary, cap)
  return {
    base,
    employee: Math.round(base * pensionBasisPoints.employee / 10000),
    employer: Math.round(base * pensionBasisPoints.employer / 10000),
    individual: Math.round(base * pensionBasisPoints.individual / 10000),
  }
}

export function pensionSalary(account: Account, month: string) {
  return account.pension?.salaries.reduce<{ month: string; amount: number } | undefined>(
    (latest, row) => row.month <= month && (!latest || row.month >= latest.month) ? row : latest, undefined)?.amount ?? 0
}

export function pensionSchedule(account: Account, cutoff: string) {
  const rows: {
    month: string; salary: number; contribution?: ReturnType<typeof pensionContribution>; confirmed: boolean; balance: number
    mandatory?: number; netReturn?: number; voluntary?: number; withdrawals?: number
  }[] = []
  const plan = account.pension
  if (!plan) return { balance: 0, rows, incomplete: false }
  const openingMonth = monthOf(account.opened)
  const statements = plan.statements.filter(row => row.date <= cutoff).sort((a, b) => a.month.localeCompare(b.month))
  const reported = new Map(statements.map(row => [row.month, row]))
  for (const row of statements) {
    if (row.month <= openingMonth && row.balance !== undefined) rows.push({ ...row, balance: row.balance, salary: 0, confirmed: true })
  }
  if (cutoff < account.opened) return { balance: rows.at(-1)?.balance ?? 0, rows, incomplete: false }
  let balance = reported.get(openingMonth)?.balance ?? plan.openingBalance
  let incomplete = false
  for (let month = addMonths(openingMonth, 1); month <= monthOf(cutoff); month = addMonths(month, 1)) {
    const statement = reported.get(month)
    const closed = monthEnd(month) <= cutoff
    if (!closed && !statement) break
    const salary = pensionSalary(account, month)
    const contribution = pensionContribution(salary, month)
    const mandatory = statement?.mandatory ?? (closed ? contribution?.individual : undefined)
    const { netReturn, voluntary, withdrawals } = statement ?? {}
    const confirmed = statement?.balance !== undefined
    balance = statement?.balance ?? balance + (mandatory ?? 0) + (netReturn ?? 0) + (voluntary ?? 0) - (withdrawals ?? 0)
    incomplete = !confirmed && (incomplete || (closed && salary > 0 && mandatory === undefined))
    rows.push({ month, salary, contribution, confirmed, balance, mandatory, netReturn, voluntary, withdrawals })
  }
  return { balance, rows, incomplete }
}

export function resultEffect(m: Movement): { kind: CategoryKind; amount: number } | undefined {
  switch (m.kind) {
    case 'income':
    case 'expense': return { kind: m.kind, amount: m.amount }
    case 'debt_payment': return { kind: 'expense', amount: (m.interest ?? 0) + (m.fees ?? 0) }
    case 'loan_receipt': return { kind: 'income', amount: m.interest ?? 0 }
    default: return undefined
  }
}

function convertResult(s: Finance, movement: Movement, amount: number, currency: Currency) {
  const native = movementCurrency(s, movement)
  if (native === currency || !amount) return amount
  const rate = movement.fx ?? rateFor(s, movement.date)
  return rate ? convert(amount, native, currency, rate) : undefined
}

export function results(s: Finance, start: string, end: string, currency: Currency, category?: string) {
  let income = 0
  let expense = 0
  let missingRate = false
  for (const m of s.journal) {
    if (m.date < start || m.date > end || (category !== undefined && m.category !== category)) continue
    const effect = resultEffect(m)
    if (!effect) continue
    const value = convertResult(s, m, effect.amount, currency)
    if (value === undefined) {
      missingRate = true
      continue
    }
    if (effect.kind === 'income') income += value
    else expense += value
  }
  return { income, expense, net: income - expense, missingRate }
}

export type ExpenseSource = 'all' | 'credit' | 'accounts'

export function expensesByCategory(s: Finance, start: string, end: string, currency: Currency, source: ExpenseSource = 'all') {
  const report = new Map<string, { amount: number; missingRate: boolean }>()
  const categories = new Set(s.categories.filter(category => category.kind === 'expense').map(category => category.id))
  for (const movement of s.journal) {
    if (movement.date < start || movement.date > end) continue
    const effect = resultEffect(movement)
    if (effect?.kind !== 'expense' || !effect.amount) continue
    const account = accountFor(s, movement.from)
    if ((source === 'credit' && account?.kind !== 'card') || (source === 'accounts' && !isCash(account))) continue
    const id = movement.category && categories.has(movement.category) ? movement.category : ''
    const row = report.get(id) ?? { amount: 0, missingRate: false }
    const value = convertResult(s, movement, effect.amount, currency)
    if (value === undefined) row.missingRate = true
    else row.amount += value
    report.set(id, row)
  }
  return report
}

export function debtSchedule(a: Account, outstanding: number, cutoff: string, paymentsMade: number) {
  let remaining = outstanding
  const schedule = []
  const periods = Math.max(1, (a.term ?? 1) - paymentsMade)
  const firstMonth = addMonths(monthOf(a.opened), 1)
  const contractualMonth = addMonths(firstMonth, paymentsMade)
  const dueDay = Number(a.opened.slice(-2))
  const cutoffMonth = monthOf(cutoff)
  const nextMonth = inMonth(cutoffMonth, dueDay) > cutoff ? cutoffMonth : addMonths(cutoffMonth, 1)
  const actualFirstMonth = contractualMonth > nextMonth ? contractualMonth : nextMonth
  for (let i = 0; i < periods && remaining > 0; i += 1) {
    const interest = Math.round(remaining * (a.apr ?? 0) / 1200)
    const regularPrincipal = Math.max(0, (a.installment ?? 0) - interest)
    const principal = i === periods - 1 ? remaining : Math.min(remaining, regularPrincipal)
    remaining -= principal
    schedule.push({ number: paymentsMade + i + 1, date: inMonth(addMonths(actualFirstMonth, i), dueDay),
      principal, interest, payment: principal + interest, remaining })
  }
  return schedule
}

export function debtTotals(s: Finance, a: Account, cutoff = today()) {
  let periodStart = a.opened
  let outstanding = -(s.journal.find(m => m.kind === 'opening' && m.to === a.id)?.amount ?? 0)
  let accumulated = 0
  let paidPrincipal = 0
  let paidInterest = 0
  let paidFees = 0
  const payments = s.journal.filter(m => m.kind === 'debt_payment' && m.to === a.id && m.date <= cutoff)
    .sort((x, y) => x.date.localeCompare(y.date))
  const accrue = (end: string) => outstanding * (a.apr ?? 0) / 36500 * Math.max(0, dayGap(periodStart, end))
  for (const m of payments) {
    accumulated += accrue(m.date)
    periodStart = m.date
    const principal = m.principal ?? 0
    outstanding -= principal
    paidPrincipal += principal
    paidInterest += m.interest ?? 0
    paidFees += m.fees ?? 0
  }
  accumulated += accrue(cutoff)
  return { outstanding, accumulated: Math.round(accumulated), paidPrincipal, paidInterest, paidFees, payments }
}

export function worth(s: Finance, currency: Currency, cutoff = today()) {
  const rates = rateFor(s, cutoff)
  const snapshot = balances(s, cutoff)
  const groups = { savings: 0, securities: 0, yield: 0, loans: 0, otherInvestments: 0, property: 0 }
  let liabilities = 0
  let shortTerm = 0
  let cash = 0
  let missingRate = false
  for (const a of s.accounts.filter(item => item.opened <= cutoff || item.pension)) {
    const native = isValuedAsset(a) ? positionValue(s, a, cutoff) : snapshot.get(a.id) ?? 0
    if (native !== 0 && a.currency !== currency && !rates) {
      missingRate = true
      continue
    }
    const value = convert(native, a.currency, currency, rates ?? 1)
    if (isCash(a)) cash += value
    if (isLiability(a) && value < 0) {
      liabilities -= value
      if (a.kind === 'card') shortTerm -= value
      else {
        const count = debtTotals(s, a, cutoff).payments.filter(m => (m.principal ?? 0) > 0).length
        const principal = debtSchedule(a, -native, cutoff, count).slice(0, 12).reduce((total, p) => total + p.principal, 0)
        shortTerm += convert(principal, a.currency, currency, rates ?? 1)
      }
    } else if (a.kind === 'loan') groups.loans += value
    else if (a.kind === 'yield' && value >= 0) groups.yield += value
    else if (isSecurity(a)) groups.securities += value
    else if (a.kind === 'asset') groups[a.assetClass === 'investment' ? 'otherInvestments' : 'property'] += value
    else if (value < 0) {
      liabilities -= value
      shortTerm -= value
    } else groups.savings += value
  }
  const assets = Object.values(groups).reduce((total, value) => total + value, 0)
  return { assets, liabilities, shortTerm, cash, groups, net: assets - liabilities, missingRate }
}

export function monthlyAverage(s: Finance, date: string, currency: Currency) {
  const first = s.journal.filter(m => (resultEffect(m)?.amount ?? 0) > 0).map(m => monthOf(m.date)).sort()[0]
  const months = first ? Array.from({ length: 3 }, (_, i) => addMonths(monthOf(date), -3 + i)).filter(m => m >= first) : []
  if (!months.length) return { expense: 0, missingRate: false }
  const totals = [...expensesByCategory(s, monthStart(months[0]), monthEnd(months[months.length - 1]), currency).values()]
  return {
    expense: totals.reduce((sum, row) => sum + row.amount, 0) / months.length,
    missingRate: totals.some(row => row.missingRate),
  }
}

export function dailyYield(s: Finance, account: Account, month: string, now = today()) {
  const start = monthStart(month)
  const end = monthEnd(month)
  const rows = []
  const days = dayGap(start, end) + 1
  const deltas = new Map<string, number>()
  for (const m of s.journal.filter(item => item.date >= start && item.date <= end)) {
    for (const item of journalEffects(m)) {
      if (item.id === account.id) deltas.set(m.date, (deltas.get(m.date) ?? 0) + item.delta)
    }
  }
  let dailyBalance = balances(s, addDays(start, -1)).get(account.id) ?? 0
  let running = 0
  let actual = 0
  let observedBalance = 0
  let observedDays = 0
  for (let i = 0; i < days; i += 1) {
    const date = addDays(start, i)
    if (date < account.opened) continue
    const isProjected = date > now
    if (!isProjected) dailyBalance += deltas.get(date) ?? 0
    const interest = Math.max(dailyBalance, 0) * (account.apr ?? 0) / 36500
    running += interest
    if (!isProjected) {
      actual += interest
      observedBalance += dailyBalance
      observedDays += 1
    }
    rows.push({ date, balance: dailyBalance, interest, running, isProjected })
  }
  return { rows, actual, projected: running, average: observedDays ? observedBalance / observedDays : 0 }
}

export function upcoming(day: number, now: string) {
  const thisMonth = inMonth(monthOf(now), day)
  const date = thisMonth < now ? inMonth(addMonths(monthOf(now), 1), day) : thisMonth
  return { date, days: dayGap(now, date) }
}

export function plannedItems(s: Finance, month: string) {
  return s.rules.filter(rule => rule.start <= month && (!rule.end || rule.end >= month))
    .flatMap(rule => {
      const occurrence = s.occurrences.find(o => o.rule === rule.id && o.month === month)
      if (occurrence?.removed) return []
      return [{ rule, occurrence, date: inMonth(month, rule.day), planned: occurrence?.amount ?? rule.amount }]
    }).sort((a, b) => a.date.localeCompare(b.date) || a.rule.name.localeCompare(b.rule.name))
}

export const budgetCurrency = (s: Finance, rule: Rule) => movementCurrency(s, rule)
export function budgetRows(s: Finance, month: string, currency: Currency) {
  const rate = rateFor(s, monthEnd(month))
  const planned = new Map<string, number>()
  const actual = new Map<string, { movement: Movement; amount?: number; nativeAmount: number; nativeCurrency: Currency }[]>()
  for (const item of plannedItems(s, month)) {
    const { rule } = item
    if (!rule.category || item.occurrence?.skipped || rule.kind === 'card_payment') continue
    const from = budgetCurrency(s, rule)
    if (from !== currency && !rate) continue
    planned.set(rule.category, (planned.get(rule.category) ?? 0) + convert(item.planned, from, currency, rate ?? 1))
  }
  for (const target of s.targets.filter(t => t.month === month)) {
    if (currency === 'DOP' || rate) planned.set(target.category, convert(target.amount, 'DOP', currency, rate ?? 1))
  }
  for (const entry of s.journal) {
    if (!entry.category || monthOf(entry.date) !== month || entry.kind === 'card_payment') continue
    const nativeAmount = entry.kind === 'loan_receipt' ? entry.interest ?? 0 : entry.amount
    const nativeCurrency = movementCurrency(s, entry)
    const entryRate = entry.fx ?? rateFor(s, entry.date)
    const amount = nativeCurrency === currency || entryRate ? convert(nativeAmount, nativeCurrency, currency, entryRate ?? 1) : undefined
    const movements = actual.get(entry.category) ?? []
    movements.push({ movement: entry, amount, nativeAmount, nativeCurrency })
    actual.set(entry.category, movements)
  }
  return s.categories.filter(category => planned.has(category.id) || actual.has(category.id)).map(category => {
    const movements = actual.get(category.id) ?? []
    return {
      ...category, planned: planned.get(category.id) ?? 0, hasBudget: planned.has(category.id), movements,
      actual: movements.reduce((sum, row) => sum + (row.amount ?? 0), 0),
    }
  })
}

export function validateMovement(s: Finance, m: Movement, now = today()) {
  if (!Number.isSafeInteger(m.amount) || m.amount <= 0) return 'Introduce un monto positivo.'
  if (!m.name.trim()) return 'No se pudo identificar el movimiento.'
  if (!m.date || m.date > now) return 'La fecha debe ser hoy o anterior. Usa partidas fijas para programar.'
  const from = accountFor(s, m.from)
  const to = accountFor(s, m.to)
  if ((from && m.date < from.opened) || (to && m.date < to.opened)) return 'La fecha precede a la apertura de una de las cuentas.'
  if (m.from && m.from === m.to) return 'Selecciona dos cuentas distintas.'
  const grouped = m.kind === 'debt_payment' || m.kind === 'loan_receipt'
  const parts = [m.principal ?? 0, m.interest ?? 0, m.fees ?? 0]
  if (grouped && (parts.some(part => !Number.isSafeInteger(part) || part < 0) || parts.reduce((sum, part) => sum + part, 0) !== m.amount)) {
    return 'Revisa el desglose del importe.'
  }

  const matching = (kind: CategoryKind) => s.categories.some(c => c.id === m.category && c.kind === kind)
  switch (m.kind) {
    case 'opening': return to && !isValuedAsset(to) && !from ? '' : 'Selecciona una cuenta válida.'
    case 'income':
      return isCash(to) && !from && matching('income') ? '' : 'Selecciona una cuenta de ahorro y una categoría de ingresos.'
    case 'expense':
      if (!(isCash(from) || from?.kind === 'card') || to || !matching('expense') || m.category === ids.savings) {
        return 'Selecciona una cuenta o tarjeta y una categoría de gastos.'
      }
      break
    case 'transfer':
      if (!isCash(from) || !isCash(to) || (m.category && m.category !== ids.savings)) return 'Selecciona las cuentas de ahorro de origen y destino.'
      break
    case 'card_payment':
      if (!isCash(from) || to?.kind !== 'card' || m.category) return 'Selecciona la cuenta de origen y la tarjeta.'
      break
    case 'debt_payment':
      if (!isCash(from) || to?.kind !== 'debt' || from?.currency !== to.currency || !matching('expense') || m.category === ids.savings) {
        return 'Selecciona una deuda y una cuenta de la misma moneda, y una categoría de gastos.'
      }
      break
    case 'loan_issue':
      if (!isCash(from) || to?.kind !== 'loan' || from?.currency !== to.currency || m.category) return 'Elige una cuenta de la misma moneda del préstamo.'
      break
    case 'loan_receipt':
      if (from?.kind !== 'loan' || !isCash(to) || from.currency !== to?.currency || !matching('income') || m.fees) {
        return 'Elige un préstamo, una cuenta de la misma moneda y una categoría de ingreso.'
      }
      break
  }

  if (from && to && from.currency !== to.currency && (!m.received || m.received <= 0 || !Number.isSafeInteger(m.received))) {
    return 'Introduce el monto recibido en la moneda de destino.'
  }
  return validateBalances({ ...s, journal: [...s.journal.filter(entry => entry.id !== m.id), m] })
}

// Match the database: validate the closing balance of each day, including later transactions.
export function validateBalances(s: Finance) {
  const limited = new Map(s.accounts.filter(account => isLiability(account) || account.kind === 'loan')
    .map(account => [account.id, { account, days: new Map<string, number>() }]))
  for (const movement of s.journal) {
    for (const { id, delta } of journalEffects(movement)) {
      const account = id && limited.get(id)
      if (account) account.days.set(movement.date, (account.days.get(movement.date) ?? 0) + delta)
    }
  }
  for (const { account, days } of limited.values()) {
    let balance = 0
    for (const [date, delta] of [...days].sort(([a], [b]) => a.localeCompare(b))) {
      balance += delta
      if (account.kind === 'loan' ? balance < 0 : balance > 0) {
        return `El cambio dejaría un abono mayor al saldo pendiente de ${account.name} el ${dayLabel(date)}. Ajusta primero los pagos vinculados.`
      }
    }
  }
  return ''
}
