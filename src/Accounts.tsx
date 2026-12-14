import { ArrowLeft, ArrowLeftRight, Bell, CreditCard, Edit3, History, Landmark, Wallet } from 'lucide-react'
import { balances, convert, isCash, money, rateFor, today, upcoming } from './finance'
import type { Account, AccountKind, Currency, Finance, Movement, MovementKind } from './model'
import { useState } from 'react'
import { BankRates } from './BankRates'
import { cardAccounts, cardCredit, creditCards } from './cards'
import { pendingAtCut } from './schedule'
import { Add, Empty, MovementList, PageHeading, Panel, Tabs } from './ui'

export interface AccountActions {
  addAccount: (kind: AccountKind, preset?: string) => void
  editAccount: (account: Account) => void
  addMovement: (kind?: MovementKind, from?: string, to?: string) => void
}

function historyPath(account: Account) {
  return `#/cuentas/${encodeURIComponent(account.id)}/historial`
}

function AccountControls({ account, edit }: { account: Account; edit: AccountActions['editAccount'] }) {
  return <div className="account-card-actions">
    <a className="icon-button compact" href={historyPath(account)} aria-label={`Ver historial de ${account.name}`} title="Ver historial"><History size={16} /></a>
    <button type="button" className="icon-button compact" aria-label={`Editar ${account.name}`} onClick={() => edit(account)}><Edit3 size={16} /></button>
  </div>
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
  return [...groups.values()]
}

function CardDates({ card, now }: { card: Account; now: string }) {
  return <div className="card-dates">
    {([[card.cut, 'Corte'], [card.due, 'Vence']] as const).map(([day, label]) => {
      const date = day ? upcoming(day, now) : undefined
      const near = date && date.days <= 5
      return <span className={near ? 'badge warning' : 'badge'} key={label}>
        {near && <Bell size={12} />}{label} {date ? date.date.split('-').slice(1).reverse().join('/') : 'sin definir'}{date?.days === 0 ? ' · hoy' : ''}
      </span>
    })}
  </div>
}

function CardBalances({ state, accounts, current, now, showDates = false }: {
  state: Finance; accounts: Account[]; current: Map<string, number>; now: string; showDates?: boolean
}) {
  return <div className="card-balances">{accounts.map(account => {
    const { limit, used, available } = cardCredit(account, current.get(account.id) ?? 0)
    const percent = limit ? used / limit * 100 : 0
    const utilization = Math.round(percent)
    const tone = !limit ? '' : utilization <= 40 ? 'positive' : utilization <= 75 ? 'warning-ink' : 'negative'
    const limitSummary = <div className="card-meta"><span>Límite {money(limit, account.currency, 2)}</span><span>{utilization}% utilizado</span></div>
    return <section key={account.id} className="card-currency-balance" aria-label={`Saldo ${account.currency}`}>
      {accounts.length > 1 && <strong className="card-currency-label">{account.currency}</strong>}
      <dl className="detail-grid"><div><dt>Balance utilizado</dt><dd>{money(used, account.currency, 2)}</dd></div><div><dt>Crédito disponible</dt><dd>{money(available, account.currency, 2)}</dd></div></dl>
      {showDates && limitSummary}
      <div className="progress"><div style={{ width: `${Math.min(100, percent)}%` }} /></div>
      <div className="card-statement-row">
        <div className="card-statement" title="Saldo de cortes cerrados que queda después de los pagos registrados.">
          Pendiente al corte: <strong className={tone}>{money(pendingAtCut(state, account, now), account.currency, 2)}</strong>
        </div>
        {showDates && <CardDates card={account} now={now} />}
      </div>
      {!showDates && limitSummary}
    </section>
  })}</div>
}

export function AccountHistory({ state, account, onView }: { state: Finance; account?: Account; onView: (movement: Movement) => void }) {
  const [query, setQuery] = useState('')
  const [currency, setCurrency] = useState<'all' | Currency>('all')
  const back = <a href="#/cuentas" className="button secondary"><ArrowLeft size={16} />Cuentas y tarjetas</a>
  if (!account) return <Panel title="Cuenta o tarjeta no disponible"><Empty text="Elige una cuenta o tarjeta para consultar su historial." action={back} /></Panel>
  const accounts = cardAccounts(state.accounts, account)
  const matching = accounts.filter(row => currency === 'all' || row.currency === currency)
  const ids = new Set(matching.map(row => row.id))
  const search = query.trim().toLocaleLowerCase('es-DO')
  const movements = state.journal.filter(movement => (ids.has(movement.from ?? '') || ids.has(movement.to ?? ''))
    && movement.name.toLocaleLowerCase('es-DO').includes(search)).sort((a, b) => b.date.localeCompare(a.date))
  const now = today()
  return <>
    <PageHeading title={account.name} subtitle={[account.institution.trim(), accounts.map(row => row.currency).join(' y ')].filter(Boolean).join(' · ')} actions={back} />
    {account.kind === 'card' && <Panel title="Resumen de la tarjeta" className="card-history-summary">
      <CardBalances state={state} accounts={accounts} current={balances(state, now)} now={now} showDates />
    </Panel>}
    <Panel title="Historial" className="account-history-panel" subtitle={account.kind !== 'card' ? 'Importes de entrada y salida en la moneda de esta cuenta.' : undefined}>
      <div className="journal-filters">
        <input type="search" aria-label="Buscar por concepto" placeholder="Buscar por concepto" value={query} onChange={event => setQuery(event.target.value)} />
        {accounts.length > 1 && <Tabs value={currency} values={[[ 'all', 'Todas las monedas' ], ['DOP', 'DOP'], ['USD', 'USD']]} set={setCurrency} />}
      </div>
      <MovementList state={state} movements={movements} accounts={matching} onView={onView} />
    </Panel>
  </>
}

export function Accounts({ state, currency, addAccount, editAccount, addMovement }: AccountActions & { state: Finance; currency: Currency }) {
  const now = today()
  const current = balances(state, now)
  const rate = rateFor(state, now)
  const savings = state.accounts.filter(isCash)
  const institutions = savingsGroups(savings)
  const cards = creditCards(state.accounts)
  const total = savings.reduce((sum, item) => sum + (item.currency === currency || rate ? convert(current.get(item.id) ?? 0, item.currency, currency, rate ?? 1) : 0), 0)
  return <>
    <PageHeading title="Cuentas y tarjetas" subtitle="Consulta tus saldos y mantén al día tus tarjetas de crédito."
      actions={<><button type="button" className="button secondary" onClick={() => addMovement('transfer')}><ArrowLeftRight size={17} />Transferir</button><Add onClick={() => addAccount('bank')}>Nueva cuenta</Add></>} />
    <Panel className="summary-banner"><span className="metric-icon green"><Wallet size={21} /></span><div><span>Liquidez consolidada</span><strong>{money(total, currency, 2)}</strong></div><small>{savings.length} {savings.length === 1 ? 'cuenta de ahorro' : 'cuentas de ahorro'}</small></Panel>
    {!rate && savings.some(a => a.currency !== currency && current.get(a.id)) && <div className="notice">La liquidez consolidada omite saldos sin una tasa USD/DOP.</div>}
    <Panel title="Cuentas de ahorro" subtitle="Balances en la moneda de cada cuenta">
      {institutions.length ? <div className="account-grid savings-grid">{institutions.map(accounts => {
        const [first] = accounts
        const grouped = accounts.length > 1
        const totals = new Map<Currency, number>()
        for (const account of accounts) totals.set(account.currency, (totals.get(account.currency) ?? 0) + (current.get(account.id) ?? 0))
        return <article className="account-card savings-group" key={first.id}>
          <header className="account-card-header">
            <span className="metric-icon green" aria-hidden="true"><Landmark size={19} /></span>
            <div>
              <h3>{grouped ? first.institution.trim() : <a className="account-name-link" href={historyPath(first)}>{first.name}</a>}</h3>
              <div className="savings-totals" aria-label={grouped ? 'Total de la institución por moneda' : 'Saldo de la cuenta'}>
                {[...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, total]) => <strong key={currency}>{money(total, currency, 2)}</strong>)}
              </div>
              {!grouped && <p>{[first.institution.trim(), first.currency].filter(Boolean).join(' · ')}</p>}
            </div>
            {!grouped && <AccountControls account={first} edit={editAccount} />}
          </header>
          {grouped && <ul>{accounts.map(account => <li className="savings-account" key={account.id}>
            <div className="savings-account-name">
              <a className="account-name-link" href={historyPath(account)}>{account.name}</a>
              <small>{account.currency}</small>
            </div>
            <strong className="savings-balance">{money(current.get(account.id) ?? 0, account.currency, 2)}</strong>
            <AccountControls account={account} edit={editAccount} />
          </li>)}</ul>}
        </article>
      })}</div> : <Empty text="Añade una cuenta de ahorro para empezar." />}
    </Panel>
    <Panel title="Tarjetas de crédito" subtitle="Utilización, fechas y pagos" action={<Add secondary onClick={() => addAccount('card')}>Nueva tarjeta</Add>}>
      {cards.length ? <><BankRates institutions={cards.map(([card]) => card.institution)} /><div className="credit-account-grid">{cards.map(accounts => {
        const [a] = accounts
        return <article className={`account-card credit-account${accounts.length > 1 ? ' dual-currency' : ''}`} key={a.id}>
          <header className="account-card-header">
            <span className="metric-icon lilac" aria-hidden="true"><CreditCard size={19} /></span>
            <div><h3><a className="account-name-link" href={historyPath(a)}>{a.name}</a></h3><p>{[a.institution, accounts.map(row => row.currency).join(' y ')].filter(Boolean).join(' · ')}</p></div>
            <AccountControls account={a} edit={editAccount} />
          </header>
          <CardBalances state={state} accounts={accounts} current={current} now={now} />
          <footer className="credit-account-footer">
            <CardDates card={a} now={now} />
            <div className="card-payment-actions">
              {accounts.map(account => <button key={account.id} type="button" className="button secondary" disabled={(current.get(account.id) ?? 0) >= 0}
                onClick={() => addMovement('card_payment', undefined, account.id)}>{accounts.length > 1 ? `Pagar en ${account.currency}` : 'Registrar pago'}</button>)}
            </div>
          </footer>
        </article>
      })}</div></> : <Empty text="Vincula una tarjeta para controlar su balance y fechas de pago." />}
    </Panel>
  </>
}
