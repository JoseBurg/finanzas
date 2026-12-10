import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { instrumentKey, marketInstrument } from './market'
import type { Instrument, MarketPrice } from './market'
import type { Account } from './model'
import { supabase } from './persistence'

const interval = 15 * 60 * 1000
const emptyPrices = new Map<string, MarketPrice>()
type State = { user: string; prices: Map<string, MarketPrice>; busy: boolean; message?: string }

function usable(price: MarketPrice, wanted: Map<string, Instrument>) {
  return !!price && wanted.has(instrumentKey(price)) && Number.isFinite(price.price) && price.price > 0
    && Number.isFinite(Date.parse(price.observedAt)) && (price.source === 'Yahoo Finance' || price.source === 'Coinbase')
}

export function useMarketPrices(accounts: Account[], user?: string) {
  const signature = useMemo(() => JSON.stringify(
    [...new Map(accounts.flatMap(account => {
      const item = marketInstrument(account)
      return item ? [[instrumentKey(item), item] as const] : []
    })).values()].sort((a, b) => instrumentKey(a).localeCompare(instrumentKey(b))),
  ), [accounts])
  const [state, setState] = useState<State>()
  const request = useRef<AbortController | undefined>(undefined)
  const lastCheck = useRef(0)
  const available = !!user && !!supabase && signature !== '[]'

  const refresh = useCallback(async () => {
    if (!supabase || !user || signature === '[]') return
    const client = supabase
    const symbols: Instrument[] = JSON.parse(signature)
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    lastCheck.current = Date.now()
    setState(prior => ({ user, prices: prior?.user === user ? prior.prices : emptyPrices, busy: true }))
    const wanted = new Map(symbols.map(item => [instrumentKey(item), item]))
    const batches = Array.from({ length: Math.ceil(symbols.length / 20) }, (_, index) => symbols.slice(index * 20, (index + 1) * 20))
    const checked = await Promise.allSettled(batches.map(async symbols => {
      const result = await client.functions.invoke<{ quotes: MarketPrice[] }>('pulso-quotes', {
        body: { symbols }, signal: controller.signal,
      })
      if (result.error || !Array.isArray(result.data?.quotes)) throw result.error ?? new Error('Respuesta de cotizaciones inválida.')
      return result.data.quotes.filter(price => usable(price, wanted))
    }))
    if (controller.signal.aborted) return
    request.current = undefined
    const quotes = checked.flatMap(result => result.status === 'fulfilled' ? result.value : [])
    const message = quotes.length === symbols.length ? undefined : quotes.length
      ? 'Algunas cotizaciones no respondieron. Se muestra el último valor disponible.'
      : 'No se pudieron actualizar las cotizaciones. Se muestra el último valor disponible.'
    setState(prior => {
      const prices = new Map(prior?.user === user ? [...prior.prices].filter(([key]) => wanted.has(key)) : [])
      for (const row of quotes) {
        const key = instrumentKey(row)
        const previous = prices.get(key)
        if (!previous || previous.observedAt <= row.observedAt) prices.set(key, row)
      }
      return { user, prices, busy: false, message }
    })
  }, [signature, user])

  useEffect(() => {
    if (!available) return
    void refresh()
    const check = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastCheck.current >= interval) void refresh()
    }
    const timer = window.setInterval(check, interval)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      request.current?.abort()
    }
  }, [available, refresh])

  return {
    available,
    prices: available && state?.user === user ? state?.prices ?? emptyPrices : emptyPrices,
    busy: state?.user === user && !!state?.busy,
    message: state?.user === user ? state?.message : undefined,
    refresh,
  }
}
