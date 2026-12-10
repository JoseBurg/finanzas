import { ArrowLeft, ArrowLeftRight, Bell, CreditCard, Edit3, History, Landmark, Wallet } from 'lucide-react'
import { balances, convert, isCash, money, rateFor, today, upcoming } from './finance'
import type { Account, AccountKind, Currency, Finance, Movement, MovementKind } from './model'
import { useState } from 'react'
import { Add, Empty, MovementList, PageHeading, Panel } from './ui'

export interface AccountActions {
  addAccount: (kind: AccountKind, preset?: string) => void
  editAccount: (account: Account) => void
  addMovement: (kind?: MovementKind, from?: string, to?: string) => void
}

function historyPath(account: Account) {
  return `#/cuentas/${encodeURIComponent(account.id)}/historial`
}

function HistoryLink({ account }: { account: Account }) {
  return <a className="icon-button compact" href={historyPath(account)} aria-label={`Ver historial de ${account.name}`} title="Ver historial"><History size={16} /></a>
}

function savingsGroups(accounts: Account[]) {
  const groups = new Map<string, Account[]>()
  for (const account of accounts) {
    const institution = account.institution.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es-DO')
    const key = institution ? `bank:${institution}` : `account:${account.id}`
    const group = groups.get(key)
    if (group) group.push(account)
    else groups.set(key, [account])
  }
  return [...groups.entries()]
}

export function AccountHistory({ state, account, onView }: { state: Finance; account?: Account; onView: (movement: Movement) => void }) {
  const [query, setQuery] = useState('')
  const back = <a href="#/cuentas" className="button secondary"><ArrowLeft size={16} />Cuentas y tarjetas</a>
  if (!account) return <Panel title="Cuenta o tarjeta no disponible"><Empty text="Elige una cuenta o tarjeta para consultar su historial." action={back} /></Panel>
  const search = query.trim().toLocaleLowerCase('es-DO')
  const movements = state.journal.filter(movement => (movement.from === account.id || movement.to === account.id)
    && movement.name.toLocaleLowerCase('es-DO').includes(search)).sort((a, b) => b.date.localeCompare(a.date))
  return <>
    <PageHeading title={account.name} subtitle={[account.institution.trim(), account.currency].filter(Boolean).join(' · ')} actions={back} />
    <Panel title="Historial" className="account-history-panel" subtitle={account.kind === 'card'
      ? 'Los cargos se muestran con signo negativo y los pagos con signo positivo.'
      : 'Importes de entrada y salida en la moneda de esta cuenta.'}>
      <div className="journal-filters"><input type="search" aria-label="Buscar por concepto" placeholder="Buscar por concepto" value={query} onChange={event => setQuery(event.target.value)} /></div>
      <MovementList state={state} movements={movements} account={account} onView={onView} />
    </Panel>
  </>
}

export function Accounts({ state, currency, addAccount, editAccount, addMovement }: AccountActions & { state: Finance; currency: Currency }) {
  const now = today()
  const current = balances(state, now)
  const rate = rateFor(state, now)
  const savings = state.accounts.filter(isCash)
  const institutions = savingsGroups(savings)
  const cards = state.accounts.filter(a => a.kind === 'card')
  const total = savings.reduce((sum, item) => sum + (item.currency === currency || rate ? convert(current.get(item.id) ?? 0, item.currency, currency, rate ?? 1) : 0), 0)
  return <>
    <PageHeading title="Cuentas y tarjetas" subtitle="Consulta tus saldos y mantén al día tus tarjetas de crédito."
      actions={<><button type="button" className="button secondary" onClick={() => addMovement('transfer')}><ArrowLeftRight size={17} />Transferir</button><Add onClick={() => addAccount('bank')}>Nueva cuenta</Add></>} />
    <Panel className="summary-banner"><span className="metric-icon green"><Wallet size={21} /></span><div><span>Liquidez consolidada</span><strong>{money(total, currency, 2)}</strong></div><small>{savings.length} {savings.length === 1 ? 'cuenta de ahorro' : 'cuentas de ahorro'}</small></Panel>
    {!rate && savings.some(a => a.currency !== currency && current.get(a.id)) && <div className="notice">La liquidez consolidada omite saldos sin una tasa USD/DOP.</div>}
    <Panel title="Cuentas de ahorro" subtitle="Balances en la moneda de cada cuenta">
      {institutions.length ? <div className="account-grid savings-grid">{institutions.map(([key, accounts]) => {
        const institution = accounts[0].institution.trim()
        return <article className="account-card savings-group" key={key}>
          <header className="account-card-header">
            <span className="metric-icon green" aria-hidden="true"><Landmark size={19} /></span>
            <div><h3>{institution || accounts[0].name}</h3>{!institution && <p>{accounts[0].currency}</p>}</div>
          </header>
          <ul>{accounts.map(account => <li className="savings-account" key={account.id}>
            {institution && <div className="savings-account-name">
              <a className="account-name-link" href={historyPath(account)}>{account.name}</a>
              <small>{account.currency}</small>
            </div>}
            <strong className="savings-balance">{money(current.get(account.id) ?? 0, account.currency, 2)}</strong>
            <div className="account-card-actions">
              <HistoryLink account={account} />
              <button type="button" className="icon-button compact" aria-label={`Editar ${account.name}`} onClick={() => editAccount(account)}><Edit3 size={16} /></button>
            </div>
          </li>)}</ul>
        </article>
      })}</div> : <Empty text="Añade una cuenta de ahorro para empezar." />}
    </Panel>
    <Panel title="Tarjetas de crédito" subtitle="Utilización, fechas y pagos" action={<Add secondary onClick={() => addAccount('card')}>Nueva tarjeta</Add>}>
      {cards.length ? <div className="account-grid compact-account-grid">{cards.map(a => {
        const used = Math.max(0, -(current.get(a.id) ?? 0))
        const available = (a.limit ?? 0) - used
        const percent = a.limit ? used / a.limit * 100 : 0
        const cut = upcoming(a.cut ?? 1, now)
        const due = upcoming(a.due ?? 1, now)
        return <article className="account-card credit-account" key={a.id}>
          <header className="account-card-header">
            <span className="metric-icon lilac" aria-hidden="true"><CreditCard size={19} /></span>
            <div><h3><a className="account-name-link" href={historyPath(a)}>{a.name}</a></h3><p>{[a.institution, a.currency].filter(Boolean).join(' · ')}</p></div>
            <div className="account-card-actions">
              <HistoryLink account={a} />
              <button type="button" className="icon-button compact" aria-label={`Editar ${a.name}`} onClick={() => editAccount(a)}><Edit3 size={16} /></button>
            </div>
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
