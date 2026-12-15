import assert from 'node:assert/strict'
import test from 'node:test'
import { createDemo } from '../src/demo.ts'
import { addMonths, balances, budgetRows, dailyYield, debtTotals, expensesByCategory, monthOf, pensionContribution, pensionSchedule, plannedItems, results, validateBalances, validateMovement, worth } from '../src/finance.ts'
import { removeRecord } from '../src/records.ts'
import { parsePensionStatements, pensionStatement } from '../src/pension-statements.ts'
import { emptyFinance, ids } from '../src/model.ts'
import { defaultTransactionTaxRate, transactionTaxAmount } from '../src/transaction-tax.ts'
import type { Finance, Movement } from '../src/model.ts'

const date = '2026-06-09'
const createState = (): Finance => ({
  ...emptyFinance(),
  accounts: [
    { id: 'bank', name: 'Banco', kind: 'bank', currency: 'DOP', opened: '2026-05-01', institution: '' },
    { id: 'card', name: 'Tarjeta', kind: 'card', currency: 'DOP', opened: '2026-05-01', institution: '' },
    { id: 'yield', name: 'Ahorro', kind: 'yield', currency: 'DOP', opened: '2026-05-01', institution: '', apr: 7.3 },
    { id: 'debt', name: 'Deuda', kind: 'debt', currency: 'DOP', opened: '2026-05-01', institution: '', apr: 12, term: 12, installment: 10000 },
    { id: 'loan', name: 'Préstamo', kind: 'loan', currency: 'DOP', opened: '2026-05-01', institution: '', monthlyRate: 2 },
  ],
  journal: [
    { id: 'opening-bank', kind: 'opening', name: 'Saldo inicial', to: 'bank', date: '2026-05-01', amount: 300000 },
    { id: 'opening-debt', kind: 'opening', name: 'Saldo inicial', to: 'debt', date: '2026-05-01', amount: -120000 },
    { id: 'opening-loan', kind: 'opening', name: 'Saldo inicial', to: 'loan', date: '2026-05-01', amount: 20000 },
  ],
})

function apply(state: Finance, item: Omit<Movement, 'id' | 'date' | 'name'>) {
  const entry: Movement = { ...item, date, name: 'Operación de prueba', id: String(state.journal.length) }
  assert.equal(validateMovement(state, entry, date), '')
  state.journal.push(entry)
}

test('compra, pago y ahorro registran el gasto una sola vez', () => {
  const state = createState()
  apply(state, { kind: 'expense', from: 'card', category: 'expense-8', amount: 5000 })
  apply(state, { kind: 'card_payment', from: 'bank', to: 'card', amount: 4000 })
  apply(state, { kind: 'transfer', from: 'bank', to: 'yield', amount: 16000, category: ids.savings })
  assert.deepEqual(results(state, '2026-06-01', date, 'DOP'), { income: 0, expense: 5000, net: -5000, missingRate: false })
  assert.equal(results(state, '2026-06-01', date, 'DOP', 'expense-8').expense, 5000)
  assert.equal(results(state, '2026-06-01', date, 'DOP', ids.savings).expense, 0)
  assert.equal(balances(state, date).get('card'), -1000)
  assert.equal(balances(state, date).get('bank'), 280000)
  assert.equal(budgetRows(state, '2026-06', 'DOP').find(c => c.id === ids.savings)?.actual, 16000)
})

test('las cuotas y cobros separan el capital de los intereses y cargos', () => {
  const state = createState()
  apply(state, { kind: 'debt_payment', from: 'bank', to: 'debt', amount: 11600, principal: 10000, interest: 1200, fees: 400, category: ids.loanPayment })
  apply(state, { kind: 'loan_receipt', from: 'loan', to: 'bank', amount: 8200, principal: 8000, interest: 200, fees: 0, category: ids.loanInterest })
  assert.deepEqual(results(state, '2026-06-01', date, 'DOP'), { income: 200, expense: 1600, net: -1400, missingRate: false })
  assert.equal(results(state, '2026-06-01', date, 'DOP', ids.loanPayment).expense, 1600)
  assert.equal(results(state, '2026-06-01', date, 'DOP', ids.loanInterest).income, 200)
  assert.equal(balances(state, date).get('loan'), 12000)
  assert.equal(debtTotals(state, state.accounts[3], date).outstanding, 110000)
  assert.equal(budgetRows(state, '2026-06', 'DOP').find(c => c.id === ids.loanPayment)?.actual, 11600)
})

test('el impuesto vinculado se registra una vez y se elimina junto con la transferencia o su destino', () => {
  const state = createState()
  const amount = 1000000
  const tax = transactionTaxAmount(amount, defaultTransactionTaxRate)
  assert.equal(tax, 2000)
  assert.equal(transactionTaxAmount(250, defaultTransactionTaxRate), 1)
  state.categories.push({ id: 'tax', name: 'Impuesto a transacciones', kind: 'expense', active: true })
  apply(state, { kind: 'transfer', from: 'bank', to: 'yield', amount })
  const transfer = state.journal.at(-1)!
  apply(state, { kind: 'expense', from: 'bank', amount: tax, category: 'tax', transactionTax: { movement: transfer.id, rate: defaultTransactionTaxRate } })
  assert.equal(balances(state, date).get('bank'), 300000 - amount - tax)
  assert.equal(balances(state, date).get('yield'), amount)
  assert.equal(results(state, '2026-06-01', date, 'DOP').expense, tax)
  for (const target of [{ type: 'movement', movement: transfer }, { type: 'account', account: state.accounts[2] }] as const) {
    const { next } = removeRecord(state, target)
    assert.equal(balances(next, date).get('bank'), 300000)
    assert.equal(results(next, '2026-06-01', date, 'DOP').expense, 0)
  }
})

test('el informe por categoría conserva la tasa histórica de cada movimiento', () => {
  const state = createState()
  state.accounts.push({ ...state.accounts[0], id: 'usd', currency: 'USD' })
  state.rates.push({ date, rate: 60 })
  apply(state, { kind: 'income', to: 'usd', category: ids.salary, amount: 1000, fx: 61 })
  apply(state, { kind: 'income', to: 'bank', category: 'income-3', amount: 700 })
  assert.equal(results(state, '2026-06-01', date, 'DOP', ids.salary).income, 61000)
  assert.equal(results(state, '2026-06-01', date, 'USD', ids.salary).income, 1000)
  assert.equal(results(state, '2026-06-01', date, 'DOP', 'income-3').income, 700)
})

test('los aportes de AFP separan las cuotas y aplican el tope vigente para cada mes', () => {
  assert.deepEqual(pensionContribution(10000000, '2026-02'), { base: 10000000, employee: 287000, employer: 710000, individual: 840000 })
  assert.equal(pensionContribution(50000000, '2026-01')?.base, 43349600)
  assert.equal(pensionContribution(50000000, '2026-02')?.base, 46446000)
  assert.equal(pensionContribution(50000000, '2025-03')?.base, 38705000)
  assert.equal(pensionContribution(10000000, '2024-01'), undefined)
})

test('el saldo AFP se actualiza por mes y un estado de cuenta reemplaza la estimación', () => {
  const state = emptyFinance()
  const fund = {
    id: 'afp', name: 'Fondo', kind: 'asset', currency: 'DOP', opened: '2026-02-28', institution: '',
    assetClass: 'investment', pension: {
      openingBalance: 10000000, salaries: [{ month: '2026-03', amount: 10000000 }, { month: '2026-05', amount: 12000000 }],
      statements: [{ month: '2026-04', date: '2026-04-18', balance: 12500000 }],
    },
  } as const
  const account: Finance['accounts'][number] = { ...fund, pension: { ...fund.pension, salaries: [...fund.pension.salaries], statements: [...fund.pension.statements] } }
  state.accounts = [account]
  assert.equal(pensionSchedule(account, '2026-02-27').balance, 0)
  assert.equal(pensionSchedule(account, '2026-04-17').balance, 10840000)
  assert.equal(pensionSchedule(account, '2026-04-18').balance, 12500000)
  const schedule = pensionSchedule(account, '2026-05-31')
  assert.deepEqual(schedule.rows.map(row => [row.month, row.confirmed, row.balance]),
    [['2026-03', false, 10840000], ['2026-04', true, 12500000], ['2026-05', false, 13508000]])
  assert.equal(worth(state, 'DOP', '2026-05-31').assets, 13508000)
  assert.equal(results(state, '2026-03-01', '2026-05-31', 'DOP').income, 0)
  assert.equal(balances(state).size, 0)
})

test('los rendimientos y aportes reales se registran una vez y el saldo reportado prevalece', () => {
  const state = emptyFinance()
  const fund: Finance['accounts'][number] = {
    id: 'afp', name: 'Fondo', kind: 'asset', currency: 'DOP', opened: '2026-07-31', institution: '',
    assetClass: 'investment', pension: {
      openingBalance: 100000, salaries: [{ month: '2026-08', amount: 1000000 }],
      statements: parsePensionStatements(
        '2026-06;10.00;90.00;50.00;0;900\n2026-07;20;90;50;0;1060\n2026-08;-12;90;50;5;1183.01',
        '2026-09-15', '2026-07',
      ),
    },
  }
  fund.pension!.statements.push(pensionStatement('2026-09', ['-5', '', '', '', ''], '2026-09-15', '2026-07'))
  state.accounts = [fund]
  assert.equal(pensionSchedule(fund, '2026-06-30').balance, 90000)
  assert.equal(worth(state, 'DOP', '2026-06-30').assets, 90000)
  assert.equal(pensionSchedule(fund, '2026-07-31').balance, 106000)
  assert.equal(pensionSchedule(fund, '2026-08-31').balance, 118301)
  assert.equal(pensionSchedule(fund, '2026-09-15').balance, 117801)
  assert.equal(pensionSchedule(fund, '2026-09-30').balance, 201801)
  assert.equal(pensionSchedule(fund, '2026-09-30').rows.at(-1)?.netReturn, -500)
  assert.equal(results(state, '2026-06-01', '2026-09-30', 'DOP').income, 0)
})

test('la carga de AFP acepta centavos, rechaza meses duplicados y exige saldo en meses anteriores al inicio', () => {
  assert.deepEqual(parsePensionStatements('2026-08\t1,250.10\t0\t20,50\t\t', '2026-09-01', '2026-07'), [
    { month: '2026-08', date: '2026-08-31', netReturn: 125010, mandatory: 0, voluntary: 2050 },
  ])
  assert.throws(() => parsePensionStatements('2026-08;1;;;;\n2026-08;2;;;;', '2026-09-01', '2026-07'), /Fila 2/)
  assert.throws(() => parsePensionStatements('2026-06;1;;;;', '2026-09-01', '2026-07'), /Incluye el saldo AFP/)
})
test('el desglose por origen coincide con el gasto real y conserva la tasa del cargo', () => {
  const state = createState()
  const card = state.accounts.find(account => account.id === 'card')!
  card.currency = 'USD'
  apply(state, { kind: 'expense', from: 'card', category: 'expense-8', amount: 200, fx: 61.5 })
  apply(state, { kind: 'card_payment', from: 'bank', to: 'card', amount: 6000, received: 100, fx: 60 })
  apply(state, { kind: 'expense', from: 'bank', category: 'expense-8', amount: 1000 })
  apply(state, { kind: 'debt_payment', from: 'bank', to: 'debt', amount: 11600, principal: 10000, interest: 1200, fees: 400, category: ids.loanPayment })
  apply(state, { kind: 'transfer', from: 'bank', to: 'yield', amount: 16000, category: ids.savings })
  const sourceTotal = (source: 'all' | 'credit' | 'accounts') => {
    const amounts = expensesByCategory(state, '2026-06-01', date, 'DOP', source)
    return [...amounts.values()].reduce((sum, row) => sum + row.amount, 0)
  }
  assert.equal(sourceTotal('credit'), 12300)
  assert.equal(sourceTotal('accounts'), 2600)
  assert.equal(sourceTotal('all'), sourceTotal('credit') + sourceTotal('accounts'))
  assert.equal(sourceTotal('all'), results(state, '2026-06-01', date, 'DOP').expense)
  assert.equal(expensesByCategory(state, '2026-06-01', date, 'DOP').get('expense-8')?.amount, 13300)
})

test('una cuenta nueva empieza vacía y omite las categorías personales sin desplazar los IDs', () => {
  const state = emptyFinance()
  assert.deepEqual([state.accounts, state.journal, state.rules, state.targets, state.quotes, state.rates], [[], [], [], [], [], []])
  const categoryIds = new Set(state.categories.map(category => category.id))
  for (const excluded of ['expense-5', 'expense-12', 'income-1', 'income-7', 'income-8']) {
    assert.ok(!categoryIds.has(excluded))
  }
  assert.ok(Object.values(ids).every(id => categoryIds.has(id)))
  const demo = createDemo(date)
  assert.ok(demo.journal.every(entry => entry.category === undefined || categoryIds.has(entry.category)))
})

test('interés diario usa el saldo al cierre y proyecta el resto del mes', () => {
  const state = createState()
  apply(state, { kind: 'transfer', from: 'bank', to: 'yield', amount: 100000 })
  const report = dailyYield(state, state.accounts[2], '2026-06', date)
  assert.equal(report.actual, 20)
  assert.equal(report.projected, 440)
  assert.equal(report.rows[9].isProjected, true)
})

test('una proyección de fin de mes ajusta el día sin tocar el diario', () => {
  const state = createDemo(date)
  state.rules.push({ id: 'end', name: 'Cierre', kind: 'expense', from: 'bank', category: 'expense-8', start: monthOf(date), amount: 5000, day: 31 })
  const future = addMonths(monthOf(date), 8)
  const before = state.journal.length
  const item = plannedItems(state, future).find(entry => entry.rule.id === 'end')
  assert.equal(item?.date, '2027-02-28')
  assert.equal(item?.occurrence, undefined)
  assert.equal(state.journal.length, before)
})

test('el patrimonio usa la valoración fechada de los activos manuales y separa los bienes', () => {
  const state = createState()
  const before = worth(state, 'DOP', date).net
  state.accounts.push({
    id: 'house', kind: 'asset', name: 'Vivienda', currency: 'DOP', opened: '2026-06-01',
    institution: '', assetClass: 'property', assetType: 'Vivienda', cost: 45000,
  }, {
    id: 'bond', kind: 'asset', name: 'Bono', currency: 'USD', opened: '2026-06-01',
    institution: '', assetClass: 'investment', assetType: 'Bono', cost: 1000,
  })
  state.rates.push({ date, rate: 60 })
  state.quotes.push(
    { account: 'house', date: '2026-06-01', price: 60000 },
    { account: 'house', date: '2026-06-10', price: 66000 },
  )
  const summary = worth(state, 'DOP', date)
  assert.equal(summary.groups.property, 6000000)
  assert.equal(summary.groups.otherInvestments, 6000000)
  assert.equal(summary.net, before + 12000000)
  assert.equal(results(state, '2026-06-01', date, 'DOP').income, 0)
})

test('eliminar un pago confirmado reabre la partida y quitar la regla conserva el diario', () => {
  const state = createDemo(date)
  const item = state.occurrences.find(o => o.movement)!
  const movement = state.journal.find(m => m.id === item.movement)!
  const rule = state.rules.find(r => r.id === item.rule)!
  const withoutMovement = removeRecord(state, { type: 'movement', movement }).next
  assert.equal(withoutMovement.occurrences.find(o => o.rule === item.rule && o.month === item.month)?.movement, undefined)
  assert.equal(withoutMovement.journal.some(m => m.id === movement.id), false)
  const withoutRule = removeRecord(state, { type: 'rule', rule }).next
  assert.equal(withoutRule.journal.some(m => m.id === movement.id), true)
  assert.equal(withoutRule.occurrences.some(o => o.rule === rule.id), false)
})

test('una corrección o eliminación que deja una tarjeta adelantada se rechaza', () => {
  const state = createState()
  apply(state, { kind: 'expense', from: 'card', category: 'expense-8', amount: 5000 })
  apply(state, { kind: 'card_payment', from: 'bank', to: 'card', amount: 4000 })
  const purchase = state.journal.find(m => m.kind === 'expense')!
  assert.match(validateMovement(state, { ...purchase, amount: 3000 }, date), /saldo pendiente/)
  assert.match(validateBalances(removeRecord(state, { type: 'movement', movement: purchase }).next), /saldo pendiente/)
  assert.equal(validateBalances(removeRecord(state, { type: 'account', account: state.accounts[1] }).next), '')
})
