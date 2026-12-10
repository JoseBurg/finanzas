import type { Account, Finance, MarketSource } from './model.ts'

export type Instrument = { kind: 'stock' | 'crypto'; symbol: string }
export type MarketPrice = Instrument & {
  price: number
  observedAt: string
  source: MarketSource
}

export function marketInstrument(account: Account): Instrument | undefined {
  if (account.currency !== 'USD' || account.marketAuto === false || (account.kind !== 'stock' && account.kind !== 'crypto')) return
  const input = account.ticker?.trim().toUpperCase() ?? ''
  const symbol = account.kind === 'stock' ? input.replace('.', '-') : input.replace(/[-/]USD$/, '')
  if (/^[A-Z0-9][A-Z0-9-]{0,14}$/.test(symbol)) return { kind: account.kind, symbol }
}

export const instrumentKey = ({ kind, symbol }: Instrument) => `${kind}:${symbol}`

export function applyMarketPrices(state: Finance, prices: ReadonlyMap<string, MarketPrice>, date: string): Finance {
  if (!prices.size) return state
  const observations = state.accounts.flatMap(account => {
    const instrument = marketInstrument(account)
    const market = instrument && prices.get(instrumentKey(instrument))
    if (!market || account.opened > date || !Number.isSafeInteger(Math.round((account.quantity ?? 0) * market.price * 100))) return []
    return [{ account: account.id, date, price: market.price, market: { source: market.source, observedAt: market.observedAt } }]
  })
  // Current valuations use market prices. Manual valuations remain the durable history.
  return observations.length ? { ...state, quotes: [...observations, ...state.quotes] } : state
}
