import { ArrowDownLeft, ArrowUpRight, Bitcoin, BriefcaseBusiness, CarFront, ChartNoAxesCombined, ChevronRight, Coins, Edit3, HandCoins, House, Landmark, Plus, RefreshCw, ShieldCheck, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Line, LineChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { balances, convert, dailyYield, dayLabel, debtSchedule, debtTotals, money, numberText, positionCost, positionValue, quoteFor, rateFor, today, upcoming } from './finance'
import type { Account, AccountKind, AssetClass, Currency, Finance, Movement } from './model'
import { pensionAssetType } from './model'
import type { AccountActions } from './Accounts'
import { PensionReport } from './Pension'
import { Add, Dialog, Empty, Metric, MovementList, PageHeading, Panel, PeriodPicker, Tabs, tooltipStyle } from './ui'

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

type PositionKind = Extract<AccountKind, 'stock' | 'crypto' | 'yield' | 'loan' | 'asset'> | 'pension'
type PortfolioView = 'summary' | PositionKind
const tabs: Array<[PortfolioView, string]> = [
  ['summary', 'Resumen'], ['stock', 'Acciones y ETFs'], ['crypto', 'Criptomonedas'],
  ['yield', 'Ahorro de alto rendimiento'], ['loan', 'Préstamos a terceros'], ['pension', 'Pensiones'], ['asset', 'Otros activos'],
]
const icons = { stock: ChartNoAxesCombined, crypto: Bitcoin, yield: Landmark, loan: HandCoins, asset: BriefcaseBusiness }
const creationOptions = [
  { kind: 'stock', label: 'Acciones y ETFs', icon: ChartNoAxesCombined },
  { kind: 'crypto', label: 'Criptomoneda', icon: Bitcoin },
  { kind: 'yield', label: 'Ahorro de alto rendimiento', icon: Landmark },
  { kind: 'loan', label: 'Préstamo a terceros', icon: HandCoins },
  { kind: 'pension', label: pensionAssetType, icon: ShieldCheck },
  { kind: 'asset', label: 'Otra inversión', icon: BriefcaseBusiness },
  { kind: 'asset', label: 'Vehículo', icon: CarFront },
  { kind: 'asset', label: 'Vivienda', icon: House },
  { kind: 'asset', label: 'Otro patrimonio', icon: Wallet },
] as const

interface PortfolioProps extends AccountActions {
  state: Finance
  currency: Currency
  month: string
  setMonth: (month: string) => void
  price: (a: Account) => void
  onImport: () => void
  openSavings: () => void
  adjustPension: (account: Account, mode: 'salary' | 'return', month?: string) => void
  market: { available: boolean; busy: boolean; message?: string; refresh: () => Promise<void> }
  viewMovement: (movement: Movement) => void
}

function PortfolioSummary({ state, currency, editAccount, openAccount, showType, openSavings, add }: Pick<PortfolioProps,'state' | 'currency' | 'editAccount' | 'openSavings'> & {
  openAccount: (account: Account) => void; showType: (kind: PositionKind, assetClass?: AssetClass) => void; add: () => void
}) {
  const snapshot = balances(state)
  const rate = rateFor(state, today())
  const rows = state.accounts.filter(account => account.kind !== 'bank' && account.kind !== 'card' && account.kind !== 'debt')
    .map(account => {
      const native = account.kind === 'yield' || account.kind === 'loan' ? snapshot.get(account.id) ?? 0 : positionValue(state, account)
      const consolidated = account.currency === currency || rate || native === 0 ? convert(native, account.currency, currency, rate ?? 1) : undefined
      const type = account.kind === 'asset' ? account.assetType : tabs.find(([kind]) => kind === account.kind)?.[1]
      return { account, native, consolidated, type, property: account.kind === 'asset' && account.assetClass === 'property' }
    })
  const investment = rows.filter(row => !row.property).reduce((total, row) => total + (row.consolidated ?? 0), 0)
  const property = rows.filter(row => row.property).reduce((total, row) => total + (row.consolidated ?? 0), 0)
  const counts = { investment: rows.filter(row => !row.property).length, property: rows.filter(row => row.property).length }
  const savings = state.accounts.filter(account => account.kind === 'bank').map(account => {
    const native = snapshot.get(account.id) ?? 0
    return account.currency === currency || rate || native === 0 ? convert(native, account.currency, currency, rate ?? 1) : undefined
  })
  const groups = [
    { name: 'Acciones y ETFs', kind: 'stock' },
    { name: 'Criptomonedas', kind: 'crypto' },
    { name: 'Ahorro de alto rendimiento', kind: 'yield' },
    { name: 'Préstamos a terceros', kind: 'loan' },
    { name: 'Fondos de pensiones', kind: 'pension' },
    { name: 'Otras inversiones', kind: 'asset', property: false },
    { name: 'Bienes patrimoniales', kind: 'asset', property: true },
  ] as const
  const bars = [
    { name: 'Cuentas de ahorro', value: savings.reduce<number>((sum, value) => sum + Math.max(0, value ?? 0), 0), open: openSavings },
    ...groups.map(group => ({
      name: group.name,
      value: rows.filter(row => (row.account.pension ? 'pension' : row.account.kind) === group.kind
        && (!('property' in group) || row.property === group.property)).reduce((sum, row) => sum + Math.max(0, row.consolidated ?? 0), 0),
      open: () => showType(group.kind, 'property' in group ? group.property ? 'property' : 'investment' : undefined),
    })),
  ].filter(row => row.value > 0).sort((a, b) => b.value - a.value)
  const largest = bars[0]?.value ?? 1
  return <>
    <div className="portfolio-metrics">
      <Metric featured title="Valor total del portafolio" value={money(investment + property, currency, 2)} icon={<BriefcaseBusiness size={19} />}
        foot={`${rows.length} ${rows.length === 1 ? 'activo registrado' : 'activos registrados'}`} />
      <Metric title="Inversiones y préstamos" value={money(investment, currency, 2)} icon={<ChartNoAxesCombined size={19} />} foot={`${counts.investment} ${counts.investment === 1 ? 'posición financiera' : 'posiciones financieras'}`} />
      <Metric title="Bienes patrimoniales" value={money(property, currency, 2)} icon={<House size={19} />} color="lilac" foot={`${counts.property} ${counts.property === 1 ? 'bien registrado' : 'bienes registrados'}`} />
    </div>
    {(rows.some(row => row.consolidated === undefined) || savings.includes(undefined)) && <div className="notice">Los importes omiten activos que requieren una tasa USD/DOP. Puedes registrarla en Configuración.</div>}
    <Panel title="Activos por tipo" subtitle={`Valor en ${currency} · Selecciona una barra para abrir el detalle`} className="asset-breakdown">
      {bars.length ? <ul>{bars.map(row => <li key={row.name}><button type="button" onClick={row.open}>
        <span className="asset-bar-label"><strong>{row.name}</strong><span>{money(row.value, currency, 2)} <ChevronRight size={14} aria-hidden="true" /></span></span>
        <span className="asset-bar-track" aria-hidden="true"><i style={{ width: `${row.value / largest * 100}%` }} /></span>
      </button></li>)}</ul> : <Empty text="Agrega activos con saldo o valoración para comparar sus importes." />}
    </Panel>
    <Panel title="Todos tus activos" subtitle="Valor actual de cada inversión y bien patrimonial.">
      {rows.length ? <div className="table-scroll"><table className="asset-table">
        <thead><tr><th>Activo</th><th>Tipo</th><th className="text-right">Valor en {currency}</th><th aria-label="Acciones" /></tr></thead>
        <tbody>{rows.map(({ account, type, native, consolidated }) => <tr key={account.id}>
          <td><button type="button" className="plain-button" onClick={() => openAccount(account)}><strong>{account.name}</strong><ChevronRight size={14} /></button></td><td>{type}</td>
          <td className="text-right no-wrap"><strong>{consolidated === undefined ? '—' : money(consolidated, currency, 2)}</strong>
            {account.currency !== currency && <small>{money(native, account.currency, 2)}</small>}</td>
          <td className="text-right"><button type="button" className="icon-button" aria-label={`Editar ${account.name}`} onClick={() => editAccount(account)}><Edit3 size={16} /></button></td>
        </tr>)}</tbody>
      </table></div> : <Empty text="Registra tu primera inversión o bien patrimonial." action={<Add onClick={add}>Agregar activo</Add>} />}
    </Panel>
  </>
}

export function Portfolio({ state, currency, month, setMonth, addAccount, editAccount, addMovement, price, viewMovement, market, onImport, openSavings, adjustPension }: PortfolioProps) {
  const [kind, setKind] = useState<PortfolioView>('summary')
  const [assetFilter, setAssetFilter] = useState<AssetClass | 'all'>('all')
  const [selected, setSelected] = useState('')
  const [choosing, setChoosing] = useState(false)
  const positions = state.accounts.filter(a => (a.pension ? 'pension' : a.kind) === kind
    && (kind !== 'asset' || assetFilter === 'all' || a.assetClass === assetFilter))
  function showType(view: PortfolioView, assetClass?: AssetClass) {
    setAssetFilter(assetClass ?? 'all')
    setKind(view)
  }
  const account = positions.find(a => a.id === selected) ?? positions[0]
  const result = account && kind === 'yield' ? dailyYield(state, account, month) : undefined
  const outstanding = account ? balances(state).get(account.id) ?? 0 : 0
  const interest = account && outstanding > 0 ? account.monthlyInterest ?? Math.round(outstanding * (account.monthlyRate ?? 0) / 100) : 0
  const openAdd = () => setChoosing(true)
  const openPosition = (a: Account) => {
    if (a.kind === 'bank' || a.kind === 'card' || a.kind === 'debt') return
    if (a.pension) {
      setKind('pension')
      setSelected(a.id)
    } else if (a.kind === 'stock' || a.kind === 'crypto' || a.kind === 'asset') editAccount(a)
    else {
      setKind(a.kind)
      setSelected(a.id)
    }
  }
  return <>
    <PageHeading title="Inversiones y patrimonio" subtitle="Consulta tus inversiones, préstamos a terceros y bienes en un solo lugar." actions={<>
      {market.available && <button type="button" className="button secondary" disabled={market.busy} onClick={() => void market.refresh()}><RefreshCw size={16} />{market.busy ? 'Actualizando…' : 'Actualizar precios'}</button>}
      {state.accounts.some(a => a.kind === 'stock' || a.kind === 'crypto') || kind === 'summary' || kind === 'stock' || kind === 'crypto'
        ? <button type="button" className="button secondary" onClick={onImport}>Importar posiciones</button> : null}
      <Add onClick={openAdd}>Agregar activo</Add>
    </>} />
    {market.message && <div className="notice" role="status">{market.message}</div>}
    <div className="section-toolbar"><Tabs value={kind} values={tabs} set={showType} /></div>
    {kind === 'summary' && <PortfolioSummary state={state} currency={currency} editAccount={editAccount} openAccount={openPosition}
      showType={showType} openSavings={openSavings} add={openAdd} />}
    {kind === 'pension' && (account ? <>
      <div className="section-toolbar"><AccountSelect accounts={positions} current={account} set={setSelected} /><div className="heading-actions">
        <PeriodPicker value={month} onChange={setMonth} />
        <button type="button" className="button secondary" onClick={() => editAccount(account)}><Edit3 size={15} />Editar fondo</button>
        <button type="button" className="button secondary" onClick={() => adjustPension(account, 'salary')}>Actualizar sueldo</button>
        <button type="button" className="button primary" onClick={() => adjustPension(account, 'return')}>Agregar rendimiento</button>
      </div></div>
      <PensionReport account={account} month={month} editReturn={selected => adjustPension(account, 'return', selected)} />
    </> : <Panel><Empty text="Registra tu fondo para estimar el saldo a partir de tu sueldo cotizable."
      action={<Add onClick={() => addAccount('asset', pensionAssetType)}>Agregar fondo de pensiones</Add>} /></Panel>)}
    {(kind === 'stock' || kind === 'crypto' || kind === 'asset') && <Panel title={tabs.find(([tab]) => tab === kind)?.[1]} subtitle="Valores según la última valoración registrada."
      action={kind === 'asset' && <Tabs value={assetFilter} values={[[ 'all', 'Todos'], ['investment', 'Inversiones'], ['property', 'Bienes']]} set={setAssetFilter} />}>
      {positions.length ? <div className="account-grid compact-account-grid">{positions.map(a => {
        const value = positionValue(state, a)
        const cost = positionCost(a)
        const gain = value - cost
        const quote = quoteFor(state, a.id)
        const current = quote?.price ?? a.cost
        const marketTime = quote?.market && new Intl.DateTimeFormat('es-DO', {
          dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Santo_Domingo',
        }).format(new Date(quote.market.observedAt))
        const Icon = a.assetType === 'Vehículo' ? CarFront : a.assetType === 'Vivienda' ? House : icons[kind]
        const custom = kind === 'asset'
        return <article className="account-card position-card" key={a.id}>
          <header className="account-card-header">
            <span className={`metric-icon ${kind === 'crypto' ? 'sand' : 'blue'}`} aria-hidden="true"><Icon size={19} /></span>
            <div><h3>{a.ticker ? `${a.ticker} · ${a.name}` : a.name}</h3><p>{custom ? a.assetType : `${numberText(a.quantity ?? 0, 8)} unidades`} · {a.currency}</p></div>
            <button type="button" className="icon-button compact" onClick={() => editAccount(a)} aria-label={`Editar ${a.name}`}><Edit3 size={16} /></button>
          </header>
          <strong>{current === undefined ? 'Sin cotización' : money(value, a.currency, 2)}</strong>
          <dl className="detail-grid">
            <div><dt>{custom ? 'Costo de adquisición' : a.costEstimated ? 'Costo promedio estimado' : 'Costo promedio'}</dt><dd>{a.cost === undefined ? '—' : money(a.cost * 100, a.currency, a.cost < 1 ? 6 : 2)}</dd></div>
            {!custom && <div><dt>Precio de mercado</dt><dd>{current === undefined ? '—' : money(current * 100, a.currency, current < 1 ? 8 : 2)}</dd></div>}
            <div><dt>Ganancia o pérdida</dt><dd className={gain >= 0 ? 'positive' : 'negative'}>{a.cost === undefined || current === undefined ? '—' : money(gain, a.currency, 2)}</dd></div>
            {!custom && <div><dt>Rendimiento</dt><dd className={gain >= 0 ? 'positive' : 'negative'}>{cost > 0 && current !== undefined ? `${numberText(gain / cost * 100, 2)}%` : '—'}</dd></div>}
          </dl>
          <footer className="position-card-footer">
            {quote?.market ? <p className="market-attribution">{quote.market.source} · {marketTime}</p>
              : quote ? <p>Valoración manual del {quote.date}</p> : current !== undefined ? <p>Valor al costo de compra</p> : null}
            <button type="button" className="button secondary" onClick={() => price(a)}>Valoraciones</button>
          </footer>
        </article>
      })}</div> : <Empty text="Aún no tienes activos de este tipo." action={<Add onClick={openAdd}>Agregar activo</Add>} />}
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
            <Tooltip formatter={n => money(Number(n), account.currency, 2)} contentStyle={tooltipStyle} /><Line type="monotone" dataKey="running" name="Interés acumulado" stroke="var(--chart-primary)" strokeWidth={3} dot={false} isAnimationActive={false} />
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
    {choosing && <Dialog title="¿Qué quieres agregar?" onClose={() => setChoosing(false)}>
      <div className="asset-picker">{creationOptions.map(({ kind: option, label, icon: Icon }) => <button type="button" key={label} onClick={() => {
        setChoosing(false)
        showType(option)
        addAccount(option === 'pension' ? 'asset' : option, label)
      }}><span className="metric-icon blue"><Icon size={18} /></span><strong>{label}</strong><ChevronRight size={16} /></button>)}</div>
    </Dialog>}
  </>
}
