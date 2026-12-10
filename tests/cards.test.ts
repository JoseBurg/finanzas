import assert from 'node:assert/strict'
import test from 'node:test'
import { cardAccounts, creditCards } from '../src/cards.ts'
import { balances, resultEffect, validateMovement } from '../src/finance.ts'
import { emptyFinance, ids } from '../src/model.ts'
import type { Account, Movement } from '../src/model.ts'
import { removeRecord } from '../src/records.ts'

const opened = '2026-01-01'
const dop: Account = { id: 'dop', kind: 'card', name: 'Visa', currency: 'DOP', institution: 'Santa Cruz', opened }
const usd: Account = { ...dop, id: 'usd', currency: 'USD' }

test('las tarjetas históricas sólo se agrupan cuando se vinculan explícitamente', () => {
  assert.deepEqual(creditCards([dop, usd]), [[dop], [usd]])
  const linked = [{ ...usd, cardGroup: 'visa' }, { ...dop, cardGroup: 'visa' }]
  assert.deepEqual(creditCards([...linked, dop]).map(group => group.map(account => account.currency)), [['DOP', 'USD'], ['DOP']])
  assert.deepEqual(cardAccounts(linked, linked[0]).map(account => account.id), ['dop', 'usd'])
})

test('un pago libera únicamente su moneda y eliminar la tarjeta incluye ambos historiales', () => {
  const state = emptyFinance()
  const linked = [{ ...dop, cardGroup: 'visa' }, { ...usd, cardGroup: 'visa' }]
  state.accounts = [{ id: 'bank', kind: 'bank', name: 'Ahorros', currency: 'DOP', institution: 'Santa Cruz', opened }, ...linked]
  state.journal = linked.map(account => ({
    id: `charge-${account.id}`, kind: 'expense', amount: 10000, name: 'Compra', date: opened, from: account.id, category: ids.loanPayment,
  }))
  const payment: Movement = {
    id: 'payment', kind: 'card_payment', date: opened, name: 'Pago USD', from: 'bank', to: 'usd', amount: 309000, received: 5000, fx: 61.8,
  }
  assert.equal(validateMovement(state, payment, opened), '')
  assert.equal(resultEffect(payment), undefined)
  state.journal.push(payment)
  const balancesAfter = balances(state, opened)
  assert.equal(balancesAfter.get('dop'), -10000)
  assert.equal(balancesAfter.get('usd'), -5000)
  assert.equal(balancesAfter.get('bank'), -309000)
  const removal = removeRecord(state, { type: 'account', account: linked[1] })
  assert.deepEqual(removal.next.accounts.map(account => account.id), ['bank'])
  assert.equal(removal.movements, 3)
  assert.equal(removal.next.journal.length, 0)
})
