import { addMonths, inMonth, monthOf, today } from './finance.ts'
import { emptyFinance, ids } from './model.ts'
import type { Movement, Rule } from './model.ts'

export function createDemo(now = today()) {
  const data = emptyFinance()
  const month = monthOf(now)
  const first = addMonths(month, -5)
  const opened = inMonth(addMonths(first, -1), 8)
  const fx = 61.5
  data.rates = [{ date: opened, rate: fx }]
  data.accounts = [
    { id: 'bank', kind: 'bank', name: 'Cuenta principal', institution: 'Banco Popular', currency: 'DOP', opened },
    { id: 'reserve', kind: 'bank', name: 'Fondo de emergencia', institution: 'BHD', currency: 'DOP', opened },
    { id: 'dollar', kind: 'bank', name: 'Ahorros en dólares', institution: 'Banco Popular', currency: 'USD', opened },
    { id: 'card', kind: 'card', name: 'Visa Platinum', institution: 'Banco Popular', currency: 'DOP', opened, limit: 11500000, cut: 15, due: 28 },
    { id: 'debt', kind: 'debt', name: 'Préstamo de vehículo', institution: 'BHD', currency: 'DOP', opened, apr: 13.5, term: 30, installment: 714000 },
    { id: 'growth', kind: 'yield', name: 'Ahorro de alto rendimiento', institution: 'Asociación Popular', currency: 'DOP', opened, apr: 7.25 },
    { id: 'voo', kind: 'stock', name: 'Vanguard S&P 500', institution: 'Interactive Brokers', currency: 'USD', opened, ticker: 'VOO', quantity: 8, cost: 465.12 },
    { id: 'btc', kind: 'crypto', name: 'Bitcoin', institution: 'Billetera personal', currency: 'USD', opened, ticker: 'BTC', quantity: 0.024, cost: 62750 },
    { id: 'vehicle-asset', kind: 'asset', name: 'Vehículo familiar', institution: '', currency: 'DOP', opened, assetClass: 'property', assetType: 'Vehículo', cost: 520000 },
    { id: 'bond', kind: 'asset', name: 'Bono en pesos', institution: '', currency: 'DOP', opened, assetClass: 'investment', assetType: 'Bono', cost: 54000 },
    { id: 'loan', kind: 'loan', name: 'Préstamo a Laura', institution: '', currency: 'DOP', opened, due: 12, monthlyRate: 1.75 },
  ]
  data.quotes = [{ account: 'voo', date: now, price: 548.28 }, { account: 'btc', date: now, price: 91230.18 }, { account: 'vehicle-asset', date: now, price: 495000 }, { account: 'bond', date: now, price: 55000 }]
  const put = (m: Omit<Movement, 'id' | 'fx'>, id = `demo-${data.journal.length}`) => {
    data.journal.push({ ...m, id, fx })
    return id
  }
  const openings: Record<string, number> = {
    bank: 105220, reserve: 71000, dollar: 860, card: -12450, debt: -184000, growth: 45000, loan: 38000,
  }
  for (const [to, value] of Object.entries(openings)) put({ kind: 'opening', date: opened, name: 'Saldo inicial', to, amount: value * 100 })

  data.rules = [
    { id: 'salary', name: 'Nómina mensual', kind: 'income', amount: 7200000, day: 1, to: 'bank', category: ids.salary },
    { id: 'rent', name: 'Alquiler del apartamento', kind: 'expense', amount: 2350000, day: 3, from: 'bank', category: 'expense-1' },
    { id: 'reserve', name: 'Aporte al fondo de emergencia', kind: 'transfer', amount: 500000, day: 5, from: 'bank', to: 'reserve', category: ids.savings },
    { id: 'vehicle', name: 'Cuota del vehículo', kind: 'debt_payment', amount: 714000, day: 8, from: 'bank', to: 'debt', category: ids.loanPayment },
    { id: 'internet', name: 'Plan móvil e internet', kind: 'expense', amount: 245000, day: 12, from: 'bank', category: 'expense-6' },
    { id: 'streaming', name: 'Suscripciones digitales', kind: 'expense', amount: 132000, day: 20, from: 'card', category: 'expense-7' },
  ].map(rule => ({ ...rule, start: first } as Rule))
  for (let i = 0; i < 6; i += 1) {
    const period = addMonths(first, i)
    const cutoff = (day: number) => inMonth(period, day)
    for (const rule of data.rules) {
      const date = cutoff(rule.day)
      if (date > now) continue
      const actual = rule.id === 'internet' && i % 2 === 0 ? 256500 : rule.amount
      const interest = (1944 - i * 64) * 100
      const movement = put({ kind: rule.kind, date, name: rule.name, amount: actual, from: rule.from,
        to: rule.to, category: rule.category,
        ...(rule.kind === 'debt_payment' ? { principal: actual - interest - 25000, interest, fees: 25000 } : {}),
      })
      data.occurrences.push({ rule: rule.id, month: period, amount: rule.amount, movement })
    }
    const entries: Array<[number, string, number, string, string, 'expense' | 'income']> = [
      [1, 'Mercado de la semana', 4250 + i * 164, 'expense-8', 'card', 'expense'],
      [2, 'Combustible', 2180 + i * 80, 'expense-3', 'card', 'expense'],
      [4, 'Alquiler de parqueo', 6500, 'income-6', 'bank', 'income'],
      [6, 'Supermercado Nacional', 3825 + i * 240, 'expense-8', 'card', 'expense'],
      [7, 'Farmacia', 1750 + i * 50, 'expense-14', 'bank', 'expense'],
      [11, 'Energía eléctrica', 3180 + i * 63, 'expense-9', 'bank', 'expense'],
      [14, 'Salida familiar', 5250 + i * 220, 'expense-15', 'card', 'expense'],
      [16, 'Consultoría de fin de semana', 9800 + i * 567, 'income-9', 'bank', 'income'],
      [19, 'Mercado y artículos del hogar', 6110 + i * 155, 'expense-8', 'card', 'expense'],
      [23, 'Mantenimiento y lavado', 3980 + i * 320, 'expense-2', 'bank', 'expense'],
    ]
    for (const [day, name, value, category, account, kind] of entries) {
      if (cutoff(day) > now) continue
      put({ kind, date: cutoff(day), name, amount: value * 100, category, ...(kind === 'income' ? { to: account } : { from: account }) })
    }
    if (cutoff(9) <= now) put({ kind: 'transfer', date: cutoff(9), name: 'Depósito a cuenta de rendimiento', amount: 220000, from: 'bank', to: 'growth' })
    if (cutoff(12) <= now) {
      const interest = (665 - Math.max(0, i - 2) * 35) * 100
      const principal = i >= 2 ? 200000 : 0
      put({ kind: 'loan_receipt', date: cutoff(12), name: 'Cobro de préstamo a Laura', amount: principal + interest,
        principal, interest, fees: 0, category: ids.loanInterest, from: 'loan', to: 'bank' })
    }
    if (cutoff(25) <= now) put({ kind: 'card_payment', date: cutoff(25), name: 'Pago a Visa Platinum', amount: 1680000, from: 'bank', to: 'card' })
    for (const [category, limit] of [['expense-8', 15800], ['expense-3', 4200], ['expense-9', 3600], ['expense-15', 5300]] as const) {
      data.targets.push({ month: period, category, amount: limit * 100 })
    }
  }
  return data
}
