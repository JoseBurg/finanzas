import { ArrowRightLeft, RefreshCw } from 'lucide-react'
import { useEffect, useState } from 'react'
import { money } from './finance'
import { supabase } from './persistence'

const providers = [
  { id: 'santa-cruz', name: 'Banco Santa Cruz', aliases: ['banco santa cruz', 'santa cruz', 'bsc', 'banco sc'], url: 'https://bsc.com.do/' },
]
type Provider = (typeof providers)[number]
type BankRate = { buy: number; sell: number; updatedAt: string }
const lastRates = new Map<string, BankRate>()
const interval = 15 * 60 * 1000
const timestamp = new Intl.DateTimeFormat('es-DO', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santo_Domingo' })
const normalize = (name: string) => name.toLocaleLowerCase('es-DO').normalize('NFD').replace(/\p{M}|\./gu, '').replace(/\s+/g, ' ').trim()

function BankRateRow({ bank }: { bank: Provider }) {
  const [rate, setRate] = useState(() => lastRates.get(bank.id))
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const client = supabase
    if (!client) return
    let request: AbortController | undefined
    async function load() {
      if (!client || request) return
      const controller = new AbortController()
      request = controller
      setStatus('loading')
      try {
        const { data, error } = await client.functions.invoke<BankRate>(`pulso-quotes?bank=${bank.id}`, { method: 'GET', signal: controller.signal })
        if (controller.signal.aborted) return
        if (error || !data || !Number.isFinite(data.buy) || data.buy <= 0 || !Number.isFinite(data.sell) ||
            data.sell < data.buy || !Number.isFinite(Date.parse(data.updatedAt))) throw new Error()
        lastRates.set(bank.id, data)
        setRate(data)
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

  return <div className="bank-rate">
    <span className="metric-icon blue" aria-hidden="true"><ArrowRightLeft size={17} /></span>
    <div className="bank-rate-heading">
      <a className="account-name-link" href={bank.url} target="_blank" rel="noreferrer">{bank.name}</a>
      <small>Tasa de referencia USD/DOP</small>
    </div>
    {rate && <dl className="bank-rate-values"><div><dt>Compra</dt><dd>{money(Math.round(rate.buy * 100), 'DOP', 2)}</dd></div><div><dt>Venta</dt><dd>{money(Math.round(rate.sell * 100), 'DOP', 2)}</dd></div></dl>}
    <small className="bank-rate-date" role="status">{rate
      ? `${status === 'error' ? 'Última tasa disponible' : 'Actualizada por el banco'} · ${timestamp.format(new Date(rate.updatedAt))}`
      : status === 'loading' && supabase ? 'Consultando tasa…' : 'Tasa disponible en el sitio del banco'}</small>
    {supabase && <button className="icon-button compact" type="button" onClick={() => setRefresh(value => value + 1)} aria-label={`Actualizar tasa de ${bank.name}`} title="Actualizar tasa" disabled={status === 'loading'}><RefreshCw size={15} /></button>}
  </div>
}

export function BankRates({ institutions }: { institutions: string[] }) {
  const names = new Set(institutions.map(normalize))
  return providers.filter(provider => provider.aliases.some(alias => names.has(alias)))
    .map(bank => <BankRateRow key={bank.id} bank={bank} />)
}
