import { ArrowLeftRight, Bell, CreditCard, Edit3, Landmark, Wallet } from 'lucide-react'
import { balances, convert, isCash, money, rateFor, today, upcoming } from './finance'
import type { Account, AccountKind, Currency, Finance, MovementKind } from './model'
import { Add, Empty, PageHeading, Panel } from './ui'

export interface AccountActions {
  addAccount: (kind: AccountKind, preset?: string) => void
  editAccount: (account: Account) => void
  addMovement: (kind?: MovementKind, from?: string, to?: string) => void
}

export function Accounts({ state, currency, addAccount, editAccount, addMovement }: AccountActions & { state: Finance; currency: Currency }) {
  const now = today()
  const current = balances(state, now)
  const rate = rateFor(state, now)
  const savings = state.accounts.filter(isCash)
  const cards = state.accounts.filter(a => a.kind === 'card')
  const total = savings.reduce((sum, item) => sum + (item.currency === currency || rate ? convert(current.get(item.id) ?? 0, item.currency, currency, rate ?? 1) : 0), 0)
  return <>
    <PageHeading title="Cuentas y tarjetas" subtitle="Consulta tus saldos y mantén al día tus tarjetas de crédito."
      actions={<><button type="button" className="button secondary" onClick={() => addMovement('transfer')}><ArrowLeftRight size={17} />Transferir</button><Add onClick={() => addAccount('bank')}>Nueva cuenta</Add></>} />
    <Panel className="summary-banner"><span className="metric-icon green"><Wallet size={21} /></span><div><span>Liquidez consolidada</span><strong>{money(total, currency, 2)}</strong></div><small>{savings.length} {savings.length === 1 ? 'cuenta de ahorro' : 'cuentas de ahorro'}</small></Panel>
    {!rate && savings.some(a => a.currency !== currency && current.get(a.id)) && <div className="notice">La liquidez consolidada omite saldos sin una tasa USD/DOP.</div>}
    <Panel title="Cuentas de ahorro" subtitle="Balances en la moneda de cada cuenta">
      {savings.length ? <div className="account-grid">{savings.map(a => <article className="account-card" key={a.id}>
        <div className="account-top"><span className="metric-icon green"><Landmark size={19} /></span>
          <button type="button" className="icon-button" aria-label={`Editar ${a.name}`} onClick={() => editAccount(a)}><Edit3 size={16} /></button></div>
        <h3>{a.name}</h3><p>{[a.institution, a.currency].filter(Boolean).join(' · ')}</p><strong>{money(current.get(a.id) ?? 0, a.currency, 2)}</strong>
      </article>)}</div> : <Empty text="Añade una cuenta de ahorro para empezar." />}
    </Panel>
    <Panel title="Tarjetas de crédito" subtitle="Utilización, fechas y pagos" action={<Add secondary onClick={() => addAccount('card')}>Nueva tarjeta</Add>}>
      {cards.length ? <div className="account-grid credit-grid">{cards.map(a => {
        const used = Math.max(0, -(current.get(a.id) ?? 0))
        const available = (a.limit ?? 0) - used
        const percent = a.limit ? used / a.limit * 100 : 0
        const cut = upcoming(a.cut ?? 1, now)
        const due = upcoming(a.due ?? 1, now)
        return <article className="account-card credit-account" key={a.id}>
          <header className="credit-account-header">
            <span className="metric-icon lilac" aria-hidden="true"><CreditCard size={19} /></span>
            <div><h3>{a.name}</h3><p>{[a.institution, a.currency].filter(Boolean).join(' · ')}</p></div>
            <button type="button" className="icon-button" aria-label={`Editar ${a.name}`} onClick={() => editAccount(a)}><Edit3 size={16} /></button>
          </header>
          <dl className="detail-grid"><div><dt>Balance utilizado</dt><dd>{money(used, a.currency, 2)}</dd></div><div><dt>Crédito disponible</dt><dd>{money(available, a.currency, 2)}</dd></div></dl>
          <div>
            <div className="progress"><div style={{ width: `${Math.min(100, percent)}%` }} /></div>
            <div className="card-meta"><span>Límite {money(a.limit ?? 0, a.currency)}</span><span>{Math.round(percent)}% utilizado</span></div>
          </div>
          <footer className="credit-account-footer">
            <div className="card-dates">
              <span className={cut.days <= 5 ? 'badge warning' : 'badge'}>{cut.days <= 5 && <Bell size={12} />}Corte {cut.date.split('-').slice(1).reverse().join('/')}{cut.days === 0 ? ' · hoy' : ''}</span>
              <span className={due.days <= 5 ? 'badge warning' : 'badge'}>{due.days <= 5 && <Bell size={12} />}Vence {due.date.split('-').slice(1).reverse().join('/')}{due.days === 0 ? ' · hoy' : ''}</span>
            </div>
            <button type="button" className="button secondary" disabled={!used} onClick={() => addMovement('card_payment', undefined, a.id)}>Registrar pago</button>
          </footer>
        </article>
      })}</div> : <Empty text="Vincula una tarjeta para controlar su balance y fechas de pago." />}
    </Panel>
  </>
}
