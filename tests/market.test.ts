import assert from 'node:assert/strict'
import test from 'node:test'
import { positionValue, quoteFor } from '../src/finance.ts'
import { applyMarketPrices, instrumentKey, marketInstrument } from '../src/market.ts'
import type { MarketPrice } from '../src/market.ts'
import { emptyFinance } from '../src/model.ts'
import { importPositions, parsePositions } from '../src/position-import.ts'

test('la cotización web actualiza la vista sin sobrescribir el precio manual ni la historia', () => {
  const state = emptyFinance()
  const row = parsePositions('stock,TEST,Ejemplo,2,10,12')
  const stored = importPositions(state, row, { institution: 'Prueba', estimated: true, opened: '2026-11-01' }).state
  const account = stored.accounts[0]
  const market: MarketPrice = { kind: 'stock', symbol: 'TEST', price: 13.25, source: 'Yahoo Finance', observedAt: '2026-12-09T21:00:00Z' }
  const prices = new Map([[instrumentKey(market), market]])
  const displayed = applyMarketPrices(stored, prices, '2026-12-10')
  assert.equal(positionValue(displayed, account, '2026-12-10'), 2650)
  assert.equal(positionValue(displayed, account, '2026-11-30'), 2400)
  assert.equal(quoteFor(displayed, account.id, '2026-12-10')?.market?.source, 'Yahoo Finance')
  assert.equal(stored.quotes.length, 1)
  assert.equal(stored.quotes[0].price, 12)
  assert.equal(marketInstrument({ ...account, marketAuto: false }), undefined)
  assert.equal(marketInstrument({ ...account, currency: 'DOP' }), undefined)
})

test('la importación conserva unidades decimales, costos desconocidos y posiciones existentes', () => {
  const seed = emptyFinance()
  const rows = parsePositions('crypto,SAMPLE,Ejemplo,1.23456789,,0.5215')
  const options = { institution: 'Prueba', estimated: true, opened: '2026-12-09' }
  const result = importPositions(seed, rows, options)
  assert.equal(result.added, 1)
  assert.equal(result.state.accounts[0].quantity, 1.23456789)
  assert.equal(result.state.accounts[0].cost, undefined)
  assert.equal(result.state.accounts[0].costEstimated, false)
  assert.equal(importPositions(result.state, rows, options).added, 0)
  assert.equal(importPositions(result.state, rows, { ...options, institution: 'Otra' }).added, 1)
  assert.throws(() => parsePositions('stock,^INVALID,Ejemplo,1,2,3'))
  assert.throws(() => parsePositions('stock,SAMPLE,Ejemplo,1,2,3\nstock,sample,Duplicada,1,2,3'))
})
