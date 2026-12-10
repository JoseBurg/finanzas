type Instrument = { kind: 'stock' | 'crypto'; symbol: string }
type Price = Instrument & { price: number; observedAt: string; source: 'Yahoo Finance' | 'Coinbase' }

const allowedOrigins = new Set(['https://joseburg.github.io', 'http://localhost:5173', 'http://localhost:3000', 'http://127.0.0.1:3000'])
const quoteCache = new Map<string, { market: Price; expires: number }>()
const cacheTime = 5 * 60 * 1000
type BankRate = { buy: number; sell: number; updatedAt: string }

const bankSources = {
  'santa-cruz': async (): Promise<BankRate> => {
    const response = await fetch('https://bsc.com.do/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        operationName: 'GetCoins',
        query: 'query GetCoins { coins { prefix price { buy sell } updatedAt } }',
      }),
      signal: AbortSignal.timeout(6000),
    })
    if (!response.ok) throw new Error('Banco no disponible.')
    const body = await response.json()
    const usd = body.data?.coins?.find((coin: { prefix?: string }) => coin.prefix === 'USD')
    const buy = Number(usd?.price?.buy)
    const sell = Number(usd?.price?.sell)
    const updated = Date.parse(usd?.updatedAt)
    if (!Number.isFinite(buy) || buy <= 0 || !Number.isFinite(sell) || sell < buy || !Number.isFinite(updated)) {
      throw new Error('El banco no devolvió una tasa válida.')
    }
    return { buy, sell, updatedAt: new Date(updated).toISOString() }
  },
}

const bankRates = new Map<string, { rate: BankRate; expires: number }>()

function instruments(value: unknown): Instrument[] {
  if (!Array.isArray(value) || !value.length || value.length > 20) throw new Error('Indica entre 1 y 20 símbolos.')
  const unique = new Map<string, Instrument>()
  for (const item of value) {
    if (!item || (item.kind !== 'stock' && item.kind !== 'crypto') ||
      typeof item.symbol !== 'string' || !/^[A-Z0-9][A-Z0-9-]{0,14}$/.test(item.symbol)) {
      throw new Error('Símbolo no válido.')
    }
    unique.set(`${item.kind}:${item.symbol}`, { kind: item.kind, symbol: item.symbol })
  }
  return [...unique.values()]
}

async function quoteFor(instrument: Instrument): Promise<Price> {
  const key = `${instrument.kind}:${instrument.symbol}`
  const cached = quoteCache.get(key)
  if (cached && cached.expires > Date.now()) return cached.market
  const crypto = instrument.kind === 'crypto'
  const url = crypto
    ? `https://api.coinbase.com/v2/prices/${instrument.symbol}-USD/spot`
    : `https://query1.finance.yahoo.com/v8/finance/chart/${instrument.symbol}?interval=1d&range=5d`
  const response = await fetch(url, {
    headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 (compatible; PulsoFinanciero/1.0)' },
    signal: AbortSignal.timeout(7000),
  })
  if (!response.ok) throw new Error('Proveedor no disponible.')
  const body = await response.json()
  const result = body.chart?.result?.[0]?.meta
  const price = crypto ? Number(body.data?.amount) : result?.regularMarketPrice
  const currency = crypto ? body.data?.currency : result?.currency
  const providerSymbol = crypto ? body.data?.base : result?.symbol
  const time = crypto ? Date.now() : Number(result?.regularMarketTime) * 1000
  if (currency !== 'USD' || providerSymbol !== instrument.symbol || !Number.isFinite(price) || price <= 0 ||
      !Number.isFinite(time) || time <= 0 || time > Date.now() + 300000) {
    throw new Error('El proveedor no devolvió una cotización válida.')
  }
  const market: Price = { ...instrument, price, observedAt: new Date(time).toISOString(), source: crypto ? 'Coinbase' : 'Yahoo Finance' }
  if (quoteCache.size >= 300) quoteCache.delete(quoteCache.keys().next().value!)
  quoteCache.set(key, { market, expires: Date.now() + cacheTime })
  return market
}

Deno.serve(async request => {
  const origin = request.headers.get('Origin')
  const headers = new Headers({
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  })
  if (origin && allowedOrigins.has(origin)) headers.set('Access-Control-Allow-Origin', origin)
  const reply = (status: number, body: unknown) => Response.json(body, { status, headers })
  if (origin && !allowedOrigins.has(origin)) return reply(403, { error: 'Origen no autorizado.' })
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  // This route serves the bank's public rates without reading user data.
  if (request.method === 'GET') {
    const bank = new URL(request.url).searchParams.get('bank') ?? ''
    if (!Object.hasOwn(bankSources, bank)) return reply(404, { error: 'Banco no disponible.' })
    const cached = bankRates.get(bank)
    if (cached && cached.expires > Date.now()) return reply(200, cached.rate)
    try {
      const rate = await bankSources[bank as keyof typeof bankSources]()
      bankRates.set(bank, { rate, expires: Date.now() + cacheTime })
      return reply(200, rate)
    } catch {
      return reply(503, { error: 'No se pudo consultar la tasa del banco.' })
    }
  }
  if (request.method !== 'POST') return reply(405, { error: 'Método no permitido.' })

  const auth = request.headers.get('Authorization')
  if (!auth?.startsWith('Bearer ')) return reply(401, { error: 'Inicia sesión para actualizar las cotizaciones.' })
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!supabaseUrl || !anonKey) return reply(503, { error: 'El servicio de cotizaciones no está configurado.' })
  try {
    const user = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { Authorization: auth, apikey: anonKey },
      signal: AbortSignal.timeout(5000),
    })
    if (!user.ok) return reply(user.status >= 500 ? 503 : 401, { error: 'No se pudo verificar tu sesión.' })
  } catch {
    return reply(503, { error: 'No se pudo verificar tu sesión.' })
  }

  let requested: Instrument[]
  try {
    const content = await request.text()
    if (content.length > 4000) return reply(413, { error: 'Solicitud demasiado grande.' })
    requested = instruments(JSON.parse(content)?.symbols)
  } catch {
    return reply(400, { error: 'Indica entre 1 y 20 símbolos válidos.' })
  }
  const settled = await Promise.allSettled(requested.map(quoteFor))
  const quotes = settled.flatMap(item => item.status === 'fulfilled' ? [item.value] : [])
  return reply(200, { quotes })
})
