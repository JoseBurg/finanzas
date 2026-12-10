import { instrumentKey, marketInstrument } from './market.ts'
import type { Account, Finance, Quote } from './model.ts'

export interface PositionRow {
  kind: 'stock' | 'crypto'
  ticker: string
  name: string
  quantity: number
  cost?: number
  price?: number
}

function positionKey(account: Pick<Account, 'kind' | 'ticker' | 'currency'>, institution = '') {
  const match = marketInstrument({ ...account, id: '', name: '', institution, opened: '' })
  return match ? `${instrumentKey(match)}:${institution.trim().toLocaleLowerCase('es')}` : undefined
}

export function parsePositions(text: string): PositionRow[] {
  const lines = text.trim().split(/\r?\n/).filter(line => line.trim())
  if (!lines.length || lines.length > 50) throw new Error('Incluye entre 1 y 50 posiciones.')
  const seen = new Set<string>()
  return lines.map((line, i) => {
    const [kind, ticker, name, units, initialCost, initialPrice, ...rest] = line.split(',').map(value => value.trim())
    const quantity = Number(units)
    const cost = initialCost ? Number(initialCost) : undefined
    const price = initialPrice ? Number(initialPrice) : undefined
    if ((kind !== 'stock' && kind !== 'crypto') || !ticker || !name || name.length > 100 || initialPrice === undefined || rest.length ||
        !Number.isFinite(quantity) || quantity <= 0 ||
        [cost, price].some(value => value !== undefined && (value < 0 || !Number.isSafeInteger(Math.round(quantity * value * 100))))) {
      throw new Error(`Revisa la posición de la línea ${i + 1}. Usa punto decimal y seis campos separados por comas.`)
    }
    const normalized = ticker.toUpperCase()
    const key = positionKey({ kind, ticker: normalized, currency: 'USD' })
    if (!key || seen.has(key)) throw new Error(`El símbolo de la línea ${i + 1} es inválido o está repetido.`)
    seen.add(key)
    return { kind, ticker: normalized, name, quantity, cost, price }
  })
}

export function importPositions(state: Finance, rows: PositionRow[], options: { institution: string; estimated: boolean; opened: string }) {
  const { estimated, opened } = options
  const institution = options.institution.trim()
  const existing = new Set(state.accounts.map(account => positionKey(account, account.institution)))
  const accounts: Account[] = []
  const quotes: Quote[] = []
  for (const row of rows) {
    const key = positionKey({ kind: row.kind, ticker: row.ticker, currency: 'USD' }, institution)
    if (!key || existing.has(key)) continue
    existing.add(key)
    const id = crypto.randomUUID()
    accounts.push({ id, opened, institution, kind: row.kind, currency: 'USD', name: row.name, ticker: row.ticker,
      quantity: row.quantity, cost: row.cost, costEstimated: row.cost !== undefined && estimated, marketAuto: true })
    if (row.price !== undefined) quotes.push({ account: id, date: opened, price: row.price })
  }
  return { state: { ...state, accounts: [...state.accounts, ...accounts], quotes: [...state.quotes, ...quotes] }, added: accounts.length }
}
