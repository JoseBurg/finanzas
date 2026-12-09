import { ArrowDownLeft, ArrowUpRight, Bitcoin, ChartNoAxesCombined, Coins, Edit3, HandCoins, Landmark, Plus, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { balances, dailyYield, dayLabel, debtSchedule, debtTotals, money, numberText, quoteFor, securityCost, securityValue, today, upcoming } from './finance'
import type { Account, AccountKind, Finance, Movement } from './model'
import type { AccountActions } from './Accounts'
import { Add, Empty, Metric, MovementList, PageHeading, Panel, PeriodPicker, Tabs } from './ui'
import { tooltipStyle } from './Dashboard'

function AccountSelect({ accounts, current, set }: { accounts: Account[]; current: Account; set: (id: string) => void }) {
  return <label className="account-select"><Landmark size={17} /><select value={current.id} onChange={e => set(e.target.value)} aria-label="Seleccionar cuenta">
    {accounts.map(a => <option key={a.id} value={a.id}>{a.name} · {a.currency}</option>)}
  </select></label>
}

export function Debts({ state, addAccount, editAccount, addMovement, viewMovement }: AccountActions & { state: Finance; viewMovement: (movement: Movement) => void }) {
  const debts = state.accounts.filter(a => a.kind === 'debt')
  const [selected, setSelected] = useState('')
  const debt = debts.find(a => a.id === selected) ?? debts[0]
  const status = debt && debtTotals(state, debt)
  const schedule = debt && status ? debtSchedule(debt, status.outstanding, today(), status.payments.filter(m => (m.principal ?? 0) > 0).length) : []
  const zeroPrincipal = schedule.some(row => row.principal === 0)
  return <>
    <PageHeading title="Deudas" subtitle="Controla el saldo, los intereses y la amortización de tus préstamos." actions={<Add onClick={() => addAccount('debt')}>Nueva deuda</Add>} />
    {debt && status ? <>
      <div className="section-toolbar"><AccountSelect accounts={debts} current={debt} set={setSelected} /><div className="heading-actions">
        <button type="button" className="button secondary" onClick={() => editAccount(debt)}><Edit3 size={15} />Editar deuda</button>
        <Add onClick={() => addMovement('debt_payment', undefined, debt.id)}>Registrar cuota</Add>
      </div></div>
      <div className="four-metrics">
        <Metric title="Saldo restante" value={money(status.outstanding, debt.currency, 2)} icon={<Wallet size={19} />} foot={`${numberText(debt.apr ?? 0)}% anual · ${debt.term} meses`} />
        <Metric title="Capital pagado" value={money(status.paidPrincipal, debt.currency, 2)} icon={<Landmark size={19} />} color="lilac" foot={`${status.payments.length} pagos registrados`} />
        <Metric title="Intereses pagados" value={money(status.paidInterest, debt.currency, 2)} icon={<Coins size={19} />} color="peach" foot={`${money(status.accumulated, debt.currency, 2)} de interés acumulado estimado`} />
        <Metric title="Otros cargos pagados" value={money(status.paidFees, debt.currency, 2)} icon={<HandCoins size={19} />} color="blue" foot="Seguros, comisiones y mora" />
      </div>
      <Panel title="Amortización proyectada" subtitle={`Cuota de referencia ${money(debt.installment ?? 0, debt.currency, 2)}. Interés mensual sobre saldo pendiente y ajuste en la última cuota.`}>
        {zeroPrincipal && <div className="notice">La cuota de referencia no cubre parte del capital en algunos meses. La última cuota incluye el saldo pendiente.</div>}
        {schedule.length ? <div className="table-scroll schedule-table"><table><thead><tr><th>Cuota</th><th>Fecha</th><th className="text-right">Capital</th><th className="text-right">Interés</th><th className="text-right">Pago</th><th className="text-right">Saldo</th></tr></thead>
          <tbody>{schedule.map(row => <tr key={row.number}><td>{row.number}</td><td>{row.date}</td>
            {[row.principal, row.interest, row.payment, row.remaining].map((value, i) => <td key={i} className="text-right no-wrap">{money(value, debt.currency, 2)}</td>)}
          </tr>)}</tbody></table></div> : <Empty text="No queda saldo por amortizar." />}
      </Panel>
      <Panel title="Historial de cuotas" subtitle="El detalle de cada cuota muestra capital, intereses y cargos.">
        <MovementList movements={[...status.payments].reverse()} state={state} onView={viewMovement} />
      </Panel>
    </> : <Panel><Empty text="Registra una deuda para consultar su amortización." action={<Add onClick={() => addAccount('debt')}>Registrar deuda</Add>} /></Panel>}
  </>
}

type PositionKind = Extract<AccountKind, 'stock' | 'crypto' | 'yield' | 'loan'>
const tabs: Array<[PositionKind, string]> = [['stock', 'Acciones y ETFs'], ['crypto', 'Criptomonedas'], ['yield', 'Ahorro de alto rendimiento'], ['loan', 'Préstamos a terceros']]
const icons = { stock: ChartNoAxesCombined, crypto: Bitcoin, yield: Landmark, loan: HandCoins }

interface PortfolioProps extends AccountActions {
  state: Finance
  month: string
  setMonth: (month: string) => void
  price: (a: Account) => void
  viewMovement: (movement: Movement) => void
}
export function Portfolio({ state, month, setMonth, addAccount, editAccount, addMovement, price, viewMovement }: PortfolioProps) {
  const [kind, setKind] = useState<PositionKind>('stock')
  const [selected, setSelected] = useState('')
  const positions = state.accounts.filter(a => a.kind === kind)
  const account = positions.find(a => a.id === selected) ?? positions[0]
  const Icon = icons[kind]
  const result = account && kind === 'yield' ? dailyYield(state, account, month) : undefined
  const outstanding = account ? balances(state).get(account.id) ?? 0 : 0
  const interest = account && outstanding > 0 ? account.monthlyInterest ?? Math.round(outstanding * (account.monthlyRate ?? 0) / 100) : 0
  return <>
    <PageHeading title="Inversiones" subtitle="Sigue el valor y el rendimiento de tus inversiones en un solo lugar." actions={<Add onClick={() => addAccount(kind)}>Nueva inversión</Add>} />
    <div className="section-toolbar"><Tabs value={kind} values={tabs} set={setKind} /></div>
    {(kind === 'stock' || kind === 'crypto') && <Panel title={kind === 'stock' ? 'Acciones y ETFs' : 'Criptomonedas'} subtitle="Valor de mercado y rendimiento no realizado a partir del último precio registrado.">
      {positions.length ? <div className="account-grid">{positions.map(a => {
        const value = securityValue(state, a)
        const cost = securityCost(a)
        const gain = value - cost
        const quote = quoteFor(state, a.id)
        return <article className="account-card position-card" key={a.id}>
          <div className="account-top"><span className={`metric-icon ${kind === 'crypto' ? 'sand' : 'green'}`}><Icon size={19} /></span>
            <button type="button" className="icon-button" onClick={() => editAccount(a)} aria-label={`Editar ${a.name}`}><Edit3 size={16} /></button></div>
          <h3>{a.ticker} · {a.name}</h3><p>{numberText(a.quantity ?? 0, 8)} unidades · {a.currency}</p>
          <strong>{money(value, a.currency, 2)}</strong>
          <dl className="detail-grid"><div><dt>Costo promedio</dt><dd>{money((a.cost ?? 0) * 100, a.currency, 2)}</dd></div>
            <div><dt>Precio de mercado</dt><dd>{money((quote?.price ?? a.cost ?? 0) * 100, a.currency, 2)}</dd></div>
            <div><dt>Ganancia o pérdida</dt><dd className={gain >= 0 ? 'positive' : 'negative'}>{money(gain, a.currency, 2)}</dd></div>
            <div><dt>Rendimiento</dt><dd className={gain >= 0 ? 'positive' : 'negative'}>{cost > 0 ? `${numberText(gain / cost * 100, 2)}%` : '—'}</dd></div>
          </dl>
          <p>{quote ? `Precio del ${quote.date}` : 'Precio estimado al costo promedio'}</p>
          <button type="button" className="button secondary" onClick={() => price(a)}>Actualizar precio</button>
        </article>
      })}</div> : <Empty text="Aún no tienes posiciones de este tipo." />}
    </Panel>}
    {kind === 'yield' && (account && result ? <>
      <div className="section-toolbar"><AccountSelect accounts={positions} current={account} set={setSelected} /><div className="heading-actions">
        <PeriodPicker value={month} onChange={setMonth} />
        <button type="button" className="button secondary" onClick={() => editAccount(account)}><Edit3 size={15} />Editar cuenta</button>
      </div></div>
      <div className="three-metrics">
        <Metric title="Balance promedio diario" value={money(result.average, account.currency, 2)} icon={<Wallet size={19} />} foot={`${numberText(account.apr ?? 0)}% de interés anual`} />
        <Metric title="Interés acumulado" value={money(result.actual, account.currency, 2)} icon={<Coins size={19} />} color="lilac" foot="En los días transcurridos" />
        <Metric title="Interés al cierre" value={money(result.projected, account.currency, 2)} icon={<ChartNoAxesCombined size={19} />} color="blue" foot="Proyección con el saldo vigente" />
      </div>
      <Panel title="Interés diario" subtitle="Se usa el saldo de cierre de cada día y una base de 365 días. Registra el interés acreditado como ingreso cuando lo abone el banco."
        action={<button className="button secondary" type="button" onClick={() => addMovement('income', undefined, account.id)}><Plus size={15} />Registrar interés</button>}>
        <div className="yield-chart" aria-label="Gráfico de interés acumulado por día"><ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={result.rows.map(row => ({ ...row, day: dayLabel(row.date) }))} margin={{ top: 10, right: 18, bottom: 4, left: 5 }}>
            <CartesianGrid stroke="var(--grid)" strokeDasharray="3 4" vertical={false} /><XAxis dataKey="day" tick={{ fontSize: 11, fill: 'var(--muted)' }} />
            <YAxis width={65} tickFormatter={n => money(n, account.currency)} tick={{ fontSize: 11, fill: 'var(--muted)' }} />
            <Tooltip formatter={n => money(Number(n), account.currency, 2)} contentStyle={tooltipStyle} /><Line type="monotone" dataKey="running" name="Interés acumulado" stroke="#478a6d" strokeWidth={3} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer></div>
        {result.rows.length ? <div className="table-scroll schedule-table"><table><thead><tr><th>Fecha</th><th className="text-right">Balance al cierre</th><th className="text-right">Interés del día</th><th className="text-right">Acumulado</th><th>Estado</th></tr></thead>
          <tbody>{result.rows.map(row => <tr key={row.date}><td>{row.date}</td><td className="text-right">{money(row.balance, account.currency, 2)}</td>
            <td className="text-right">{money(row.interest, account.currency, 2)}</td><td className="text-right">{money(row.running, account.currency, 2)}</td>
            <td><span className={`badge ${row.isProjected ? '' : 'green'}`}>{row.isProjected ? 'Proyección' : 'Devengado'}</span></td></tr>)}</tbody></table></div>
          : <Empty text="La cuenta aún no estaba abierta en el mes seleccionado." />}
      </Panel>
    </> : <Panel><Empty text="Registra una cuenta de alto rendimiento para calcular el interés diario." /></Panel>)}
    {kind === 'loan' && (account ? <>
      <div className="section-toolbar"><AccountSelect accounts={positions} current={account} set={setSelected} /><div className="heading-actions">
        <button className="button secondary" type="button" onClick={() => editAccount(account)}><Edit3 size={16} />Editar condiciones</button>
        <button className="button secondary" type="button" onClick={() => addMovement('loan_issue', undefined, account.id)}><ArrowUpRight size={16} />Desembolsar capital</button>
        <button className="button primary" type="button" onClick={() => addMovement('loan_receipt', account.id)}><ArrowDownLeft size={16} />Registrar cobro</button>
      </div></div>
      <div className="three-metrics">
        <Metric title="Capital vigente" value={money(outstanding, account.currency, 2)} icon={<Wallet size={19} />} foot="Saldo por recuperar" />
        <Metric title="Interés mensual esperado" value={money(interest, account.currency, 2)} icon={<Coins size={19} />} color="sand"
          foot={account.monthlyInterest !== undefined ? 'Monto fijo mensual' : `${numberText(account.monthlyRate ?? 0, 2)}% sobre capital vigente`} />
        <Metric title="Próximo cobro" value={dayLabel(upcoming(account.due ?? 1, today()).date)} icon={<HandCoins size={19} />} color="lilac" foot={`Día ${account.due} de cada mes`} />
      </div>
      <Panel title="Desembolsos y cobros" subtitle="Abre un cobro para consultar sus importes de capital e interés.">
        <MovementList movements={state.journal.filter(m => (m.from === account.id || m.to === account.id) && m.kind !== 'opening').sort((a, b) => b.date.localeCompare(a.date))}
          state={state} onView={viewMovement} />
      </Panel>
    </> : <Panel><Empty text="Registra un préstamo a terceros para controlar el capital y los cobros." /></Panel>)}
  </>
}
