import { readFile, writeFile } from 'node:fs/promises'

const bank = 'santa-cruz'
const publishedUrl = 'https://joseburg.github.io/finanzas/bank-rates.json'

async function fetchJson(url, options) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(18000) })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.json()
}

function valid(rate) {
  return rate && Number.isFinite(rate.buy) && rate.buy > 0
    && Number.isFinite(rate.sell) && rate.sell >= rate.buy && Number.isFinite(Date.parse(rate.updatedAt))
}

async function santaCruz() {
  const body = await fetchJson('https://bsc.com.do/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      operationName: 'GetCoins',
      query: 'query GetCoins { coins { prefix price { buy sell } updatedAt } }',
    }),
  })
  const usd = body.data?.coins?.find(coin => coin.prefix === 'USD')
  const rate = { buy: Number(usd?.price?.buy), sell: Number(usd?.price?.sell), updatedAt: usd?.updatedAt }
  if (!valid(rate)) throw new Error('Banco Santa Cruz no devolvió una tasa USD válida.')
  return { ...rate, updatedAt: new Date(rate.updatedAt).toISOString(), checkedAt: new Date().toISOString() }
}

let rate
try {
  rate = await santaCruz()
} catch (error) {
  console.warn(`No se pudo actualizar la tasa de Banco Santa Cruz: ${error.message}`)
  try {
    const previous = (await fetchJson(publishedUrl, { cache: 'no-cache' }))[bank]
    if (valid(previous) && Number.isFinite(Date.parse(previous.checkedAt))) rate = previous
  } catch {
    console.warn('No hay una tasa anterior disponible en Pulso.')
  }
  rate ??= JSON.parse(await readFile(new URL('./santa-cruz-rate.json', import.meta.url), 'utf8'))
  rate = { ...rate, stale: true }
}

await writeFile(new URL('../dist/bank-rates.json', import.meta.url), JSON.stringify({ [bank]: rate }) + '\n')
