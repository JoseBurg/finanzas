import { ArrowRightLeft, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { money } from './finance'

const providers = [
  { id: 'santa-cruz', name: 'Banco Santa Cruz', aliases: ['banco santa cruz', 'santa cruz', 'bsc', 'banco sc'], url: 'https://bsc.com.do/' },
]
type Provider = (typeof providers)[number]
type BankRate = { buy: number; sell: number; updatedAt: string; checkedAt: string; stale?: boolean }
const lastRates = new Map<string, BankRate>()
const interval = 15 * 60 * 1000
const maxVerificationAge = 2 * 60 * 60 * 1000
const timestamp = new Intl.DateTimeFormat('es-DO', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santo_Domingo' })
const normalize = (name: string) => name.toLocaleLowerCase('es-DO').normalize('NFD').replace(/\p{M}|\./gu, '').replace(/\s+/g, ' ').trim()

function BankRateRow({ bank }: { bank: Provider }) {
  const [rate, setRate] = useState(() => lastRates.get(bank.id))
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    let request: AbortController | undefined
    async function load() {
      if (request) return
      const controller = new AbortController()
      request = controller
      setStatus('loading')
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}bank-rates.json`, { cache: 'no-cache', signal: controller.signal })
        if (!response.ok) throw new Error()
        const rates = await response.json() as Record<string, BankRate | undefined>
        if (controller.signal.aborted) return
        const rate = rates?.[bank.id]
        if (!rate || !Number.isFinite(rate.buy) || rate.buy <= 0 || !Number.isFinite(rate.sell) ||
            rate.sell < rate.buy || !Number.isFinite(Date.parse(rate.updatedAt)) || !Number.isFinite(Date.parse(rate.checkedAt))) throw new Error()
        lastRates.set(bank.id, rate)
        setRate(rate)
        setStatus('ready')
      } catch {
        if (!controller.signal.aborted) setStatus('error')
      } finally {
        request = undefined
      }
    }
    void load()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load() }, interval)
    return () => { clearInterval(timer); request?.abort() }
  }, [bank.id, refresh])

  const stale = rate && (status === 'error' || rate.stale || Date.now() - Date.parse(rate.checkedAt) > maxVerificationAge)
  return <div className="bank-rate">
    <span className="metric-icon blue" aria-hidden="true"><ArrowRightLeft size={17} /></span>
    <div className="bank-rate-heading">
      <a className="account-name-link" href={bank.url} target="_blank" rel="noreferrer">{bank.name}</a>
      <small>Tasa de referencia USD/DOP</small>
    </div>
    {rate && <dl className="bank-rate-values"><div><dt>Compra</dt><dd>{money(Math.round(rate.buy * 100), 'DOP', 2)}</dd></div><div><dt>Venta</dt><dd>{money(Math.round(rate.sell * 100), 'DOP', 2)}</dd></div></dl>}
    <small className="bank-rate-date" role="status">{rate
      ? `${stale ? 'Última tasa disponible' : 'Publicada por el banco'} · ${timestamp.format(new Date(rate.updatedAt))}`
      : status === 'loading' ? 'Consultando tasa…' : 'Tasa disponible en el sitio del banco'}</small>
    <button className="icon-button compact" type="button" onClick={() => setRefresh(value => value + 1)} aria-label={`Consultar última tasa de ${bank.name}`} title="Consultar última tasa" disabled={status === 'loading'}><RefreshCw size={15} /></button>
  </div>
}

export function BankRates({ institutions }: { institutions: string[] }) {
  const names = new Set(institutions.map(normalize))
  return providers.filter(provider => provider.aliases.some(alias => names.has(alias)))
    .map(bank => <BankRateRow key={bank.id} bank={bank} />)
}
