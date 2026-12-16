import assert from 'node:assert/strict'
import test from 'node:test'
import { emptyFinance, ids } from '../src/model.ts'
import { budgetRows } from '../src/finance.ts'
import { removeRecord } from '../src/records.ts'
import { calendarDays, calendarItems, calendarUrgency, cardPaymentsThrough, pendingAtCut } from '../src/schedule.ts'

test('el calendario comienza en lunes y conserva el 29 de febrero', () => {
  const days = calendarDays('2028-02')
  assert.equal(days[0], '2028-01-31')
  assert.ok(days.includes('2028-02-29'))
  assert.equal(days.at(-1), '2028-03-05')
  assert.equal(days.length % 7, 0)
})

test('el semáforo separa la urgencia de la confirmación y aplica los límites de días', () => {
  const state = emptyFinance()
  state.rules = [
    { id: 'income', name: 'Nómina', kind: 'income', amount: 51100, day: 6, start: '2026-12', calendar: true },
    { id: 'bill', name: 'Servicio', kind: 'expense', amount: 12700, day: 13, start: '2026-12', calendar: true },
    { id: 'saved', name: 'Ahorro', kind: 'transfer', amount: 2000, day: 17, start: '2026-12', calendar: true },
  ]
  const [income, bill, saving] = calendarItems(state, '2026-12', '2026-12-10')
  assert.equal(income.flow, 'income')
  assert.equal(bill.flow, 'payment')
  assert.equal(saving.flow, 'transfer')
  assert.equal(calendarUrgency(income, '2026-12-10'), 'urgent')
  assert.equal(calendarUrgency(bill, '2026-12-10'), 'urgent')
  assert.equal(calendarUrgency(bill, '2026-12-09'), 'soon')
  assert.equal(calendarUrgency(saving, '2026-12-10'), 'soon')
  assert.equal(calendarUrgency(saving, '2026-12-09'), 'later')
  state.journal = [{ id: 'paid', date: '2026-12-10', kind: 'expense', name: 'Servicio', amount: 11100 }]
  state.occurrences = [
    { rule: 'bill', month: '2026-12', amount: 12700, movement: 'paid' },
    { rule: 'saved', month: '2026-12', amount: 2000, skipped: true },
  ]
  const [, paid, skipped] = calendarItems(state, '2026-12', '2026-12-10')
  assert.equal(paid.amount, 11100)
  assert.equal(paid.status, 'done')
  assert.equal(skipped.status, 'skipped')
  assert.equal(calendarUrgency(paid, '2026-12-10'), undefined)
  assert.equal(calendarUrgency(skipped, '2026-12-10'), undefined)
})

test('los cortes asignan los pagos al saldo más antiguo y no duplican cargos en otros meses', () => {
  const state = emptyFinance()
  state.accounts = [{ id: 'card', kind: 'card', name: 'Visa USD', currency: 'USD', opened: '2026-01-01', institution: '', cut: 25, due: 10 }]
  state.journal = [
    { id: 'january', date: '2026-01-13', kind: 'expense', name: 'Compra enero', from: 'card', amount: 20000 },
    { id: 'early', date: '2026-02-01', kind: 'card_payment', name: 'Pago parcial', to: 'card', amount: 600000, received: 10000 },
    { id: 'february', date: '2026-02-15', kind: 'expense', name: 'Compra febrero', from: 'card', amount: 30000 },
    { id: 'later', date: '2026-02-26', kind: 'card_payment', name: 'Pago posterior', to: 'card', amount: 15000 },
    { id: 'new', date: '2026-02-28', kind: 'expense', name: 'Compra nuevo ciclo', from: 'card', amount: 7000 },
  ]
  const now = '2026-03-03'
  assert.equal(pendingAtCut(state, state.accounts[0], '2026-01-24'), 0)
  assert.equal(pendingAtCut(state, state.accounts[0], '2026-02-24'), 10000)
  assert.equal(pendingAtCut(state, state.accounts[0], '2026-02-25'), 40000)
  assert.equal(pendingAtCut(state, state.accounts[0], now), 25000)
  const [february] = calendarItems(state, '2026-02', now)
  const [march] = calendarItems(state, '2026-03', now)
  const [april] = calendarItems(state, '2026-04', now)
  assert.equal(february.date, '2026-02-10')
  assert.equal(february.status, 'done')
  assert.equal(march.amount, 25000)
  assert.equal(march.currency, 'USD')
  assert.equal(april.amount, 7000)
  assert.equal(calendarItems(state, '2026-05', now).length, 0)
})

test('una regla de cuota reemplaza la proyección y el préstamo muestra solo el interés pendiente', () => {
  const state = emptyFinance()
  state.accounts = [
    { id: 'debt', name: 'Deuda', kind: 'debt', currency: 'DOP', institution: '', opened: '2026-11-04', installment: 20000, term: 6 },
    { id: 'loan', name: 'Préstamo', kind: 'loan', currency: 'DOP', institution: '', opened: '2026-11-04', due: 14, monthlyRate: 2 },
  ]
  state.journal = [
    { id: 'debt', date: '2026-11-04', kind: 'opening', name: 'Deuda', to: 'debt', amount: -120000 },
    { id: 'loan', date: '2026-11-04', kind: 'opening', name: 'Préstamo', to: 'loan', amount: 100000 },
    { id: 'receipt', date: '2026-12-09', kind: 'loan_receipt', name: 'Abono', from: 'loan', amount: 1200, interest: 700, principal: 500 },
  ]
  const now = '2026-12-10'
  const [debt, loan] = calendarItems(state, '2026-12', now)
  assert.equal(debt.source.type, 'debt')
  assert.equal(debt.date, '2026-12-04')
  assert.equal(loan.amount, 1290)
  assert.equal(loan.flow, 'income')
  state.rules = [{ id: 'planned', name: 'Cuota programada', kind: 'debt_payment', to: 'debt', category: ids.loanPayment, amount: 21000, day: 5, start: '2026-12', calendar: true }]
  const scheduled = calendarItems(state, '2026-12', now).filter(item => item.flow === 'payment')
  assert.equal(scheduled.length, 1)
  assert.equal(scheduled[0].source.type, 'rule')
  assert.equal(scheduled[0].amount, 21000)
})

test('las metas y las reglas sin agenda cuentan en el presupuesto sin generar vencimientos', () => {
  const state = emptyFinance()
  const month = '2026-12'
  state.rules = [
    { id: 'old', name: 'Transporte', kind: 'expense', category: 'expense-3', amount: 30000, day: 10, start: month },
    { id: 'new', name: 'Comida', kind: 'expense', category: 'expense-8', amount: 25000, day: 1, start: month, calendar: false },
    { id: 'scheduled', name: 'Luz', kind: 'expense', category: 'expense-9', amount: 10000, day: 20, start: month, calendar: true },
  ]
  state.targets = [{ month, category: 'expense-8', amount: 120000 }]
  state.journal = [{ id: 'spend', date: '2026-12-10', kind: 'expense', name: 'Compra', amount: 30000, category: 'expense-8' }]
  assert.deepEqual(calendarItems(state, month, '2026-12-15').map(row => row.name), ['Luz'])
  const rows = budgetRows(state, month, 'DOP')
  assert.equal(rows.find(row => row.id === 'expense-3')?.planned, 30000)
  assert.equal(rows.find(row => row.id === 'expense-8')?.planned, 120000)
  assert.equal(rows.find(row => row.id === 'expense-8')?.actual, 30000)
})

test('quitar una partida confirmada del mes conserva el movimiento y los meses siguientes', () => {
  const state = emptyFinance()
  const rule = { id: 'luz', kind: 'expense', name: 'Luz', start: '2026-12', day: 12, amount: 12000, category: 'expense-9', calendar: true } as const
  state.rules = [rule]
  state.journal = [{ id: 'paid', kind: 'expense', name: 'Luz pagada', date: '2026-12-10', amount: 11500, category: 'expense-9' }]
  state.occurrences = [{ rule: rule.id, month: '2026-12', amount: 12500, movement: 'paid' }]

  const { next } = removeRecord(state, { type: 'occurrence', rule, month: '2026-12' })
  assert.deepEqual(next.journal, state.journal)
  assert.deepEqual(next.rules, state.rules)
  assert.equal(next.occurrences[0].movement, 'paid')
  assert.equal(calendarItems(next, '2026-12', '2026-12-15').length, 0)
  const december = budgetRows(next, '2026-12', 'DOP').find(row => row.id === 'expense-9')
  assert.equal(december?.hasBudget, false)
  assert.equal(december?.actual, 11500)
  assert.equal(budgetRows(next, '2027-01', 'DOP').find(row => row.id === 'expense-9')?.planned, 12000)
  assert.equal(calendarItems(next, '2027-01', '2026-12-15')[0]?.name, 'Luz')
})

test('el pendiente manual conserva el saldo total y descuenta pagos nuevos del mismo día', () => {
  const state = emptyFinance()
  const date = '2026-12-01'
  const card = { id: 'card', kind: 'card', name: 'Visa', currency: 'USD', opened: '2026-11-27', institution: '', cut: 25, due: 10 } as const
  state.journal = [
    { id: 'opening', date: card.opened, kind: 'opening', name: 'Saldo inicial', to: card.id, amount: -80000 },
    { id: 'before', date, kind: 'card_payment', name: 'Pago registrado', to: card.id, amount: 590000, received: 10000 },
  ]
  const adjusted = { ...card, cardStatement: { date, amount: 50000, paid: cardPaymentsThrough(state, card, date) } }
  state.accounts = [adjusted]
  assert.equal(pendingAtCut(state, adjusted, date), 50000)
  assert.equal(pendingAtCut(state, adjusted, '2026-11-30'), 0)
  assert.equal(calendarItems(state, '2026-12', date)[0]?.amount, 50000)
  state.journal.push(
    { id: 'after', date, kind: 'card_payment', name: 'Pago nuevo', to: card.id, amount: 5000 },
    { id: 'new', date: '2026-12-03', kind: 'expense', name: 'Compra nueva', from: card.id, amount: 2000 },
  )
  assert.equal(pendingAtCut(state, adjusted, '2026-12-24'), 45000)
  assert.equal(pendingAtCut(state, adjusted, '2026-12-25'), 67000)
})
