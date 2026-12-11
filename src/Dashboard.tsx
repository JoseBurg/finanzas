import { Activity, ArrowDownLeft, ArrowRight, ArrowUpRight, CalendarDays, ChartNoAxesCombined, CircleDollarSign, Scale, ShieldCheck, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { addMonths, money, monthEnd, monthLabel, monthStart, monthlyAverage, numberText, resultEffect, results, today, worth } from './finance'
import { ids } from './model'
import type { CategoryKind, Currency, Finance, Movement } from './model'
import { Empty, Field, FlowIcon, Metric, MovementList, PageHeading, Panel, PeriodPicker, Select, Tabs } from './ui'

export interface DashboardProps {
  state: Finance
  currency: Currency
  month: string
  setMonth: (month: string) => void
  openMovements: () => void
  openCalendar: () => void
  viewMovement: (movement: Movement) => void
}

const groupColors = ['#2f5fa9', '#6e9de1', '#a8c7ee', '#66aaa9', '#9588d6', '#e0af77']
function compactMoney(value: number, currency: Currency) {
  if (value === 0) return '0'
  const val = value / 100
  return Math.abs(val) >= 1000 ? `${numberText(val / 1000, 1)} mil` : money(value, currency)
}

export function Dashboard({ state, currency, month, setMonth, openMovements, openCalendar, viewMovement }: DashboardProps) {
  const [period, setPeriod] = useState<'month' | 'year'>('month')
  const now = today()
  const cutoff = monthEnd(month) < now ? monthEnd(month) : now
  const start = period === 'month' ? monthStart(month) : `${month.slice(0, 4)}-01-01`
  const end = period === 'month' ? monthEnd(month) : `${month.slice(0, 4)}-12-31`
  const snapshot = worth(state, currency, cutoff)
  const current = results(state, start, end, currency)
  const prior = period === 'month' ? addMonths(month, -1) : addMonths(month, -12)
  const previous = results(state, period === 'month' ? monthStart(prior) : `${prior.slice(0, 4)}-01-01`,
    period === 'month' ? monthEnd(prior) : `${prior.slice(0, 4)}-12-31`, currency)
  const avg = monthlyAverage(state, cutoff, currency)
  const labels = ['Cuentas de ahorro', 'Acciones y cripto', 'Ahorro de alto rendimiento', 'Préstamos a terceros', 'Otras inversiones', 'Bienes patrimoniales']
  const distribution = Object.values(snapshot.groups).map((value, i) => ({ name: labels[i], value, color: groupColors[i] })).filter(row => row.value > 0)
  const months = Array.from({ length: period === 'month' ? 6 : 12 }, (_, i) =>
    period === 'month' ? addMonths(month, i - 5) : addMonths(`${month.slice(0, 4)}-01`, i))
  const series = months.map(key => {
    const flow = results(state, monthStart(key), monthEnd(key), currency)
    return { ...flow, month: monthLabel(key, true), active: key === month }
  })
  const transactionRows = state.journal.filter(m => m.kind !== 'opening' && m.date >= start && m.date <= end)
    .sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5)
  const trend = (value: number, before: number) => {
    if (!before) return <span>{period === 'month' ? 'En el mes seleccionado' : 'En el año seleccionado'}</span>
    const change = (value - before) / before * 100
    return <><span className={`trend ${change >= 0 ? 'positive' : 'muted'}`}><FlowIcon positive={change >= 0} />{numberText(Math.abs(change))}%</span><span>{period === 'month' ? 'vs. mes previo' : 'vs. año previo'}</span></>
  }
  const health = [
    { label: 'Cobertura de gastos', value: avg ? `${numberText(snapshot.cash / avg)} meses` : '—', icon: <ShieldCheck size={18} />, detail: 'Efectivo ÷ gasto medio de hasta 3 meses cerrados' },
    { label: 'Liquidez corriente', value: snapshot.shortTerm ? `${numberText(snapshot.cash / snapshot.shortTerm, 2)}×` : '—', icon: <Wallet size={18} />, detail: 'Efectivo ÷ pasivos a 12 meses' },
    { label: 'Solvencia', value: snapshot.liabilities ? `${numberText(snapshot.assets / snapshot.liabilities, 2)}×` : '—', icon: <Scale size={18} />, detail: 'Activos ÷ pasivos totales' },
    { label: 'Endeudamiento', value: snapshot.assets ? `${numberText(snapshot.liabilities / snapshot.assets * 100)}%` : '—', icon: <Activity size={18} />, detail: 'Pasivos ÷ activos totales' },
  ]

  return <>
    <PageHeading title="Resumen financiero" subtitle="Una vista clara de tu dinero y de cómo se mueve." actions={<><button className="button secondary" type="button" onClick={openCalendar}><CalendarDays size={16} />Calendario</button><PeriodPicker value={month} onChange={setMonth} /></>} />
    {(snapshot.missingRate || current.missingRate) && <div className="notice">La vista consolidada omite saldos o movimientos que no tienen una tasa USD/DOP para la fecha correspondiente.</div>}
    <div className="dashboard-metrics">
      <Metric featured title="Patrimonio neto" value={money(snapshot.net, currency)} icon={<Wallet size={19} />}
        foot={<><span>Activos {money(snapshot.assets, currency)}</span><span className="worth-dot" /><span>Pasivos {money(snapshot.liabilities, currency)}</span></>} />
      <Metric title="Ingresos" value={money(current.income, currency)} icon={<ArrowDownLeft size={21} />} foot={trend(current.income, previous.income)} />
      <Metric title="Gastos" value={money(current.expense, currency)} icon={<ArrowUpRight size={21} />} color="peach" foot={trend(current.expense, previous.expense)} />
      <Metric title="Flujo neto" value={money(current.net, currency)} icon={<ChartNoAxesCombined size={19} />} color="lilac"
        foot={<>{current.income ? <span className={current.net >= 0 ? 'positive' : 'muted'}>{numberText(current.net / current.income * 100)}%</span> : null}<span>Capacidad de ahorro</span></>} />
    </div>
    <div className="dashboard-charts">
      <Panel title="Estado de resultados" subtitle="Ingresos y gastos por mes" className="flow-panel"
        action={<Tabs value={period} values={[[ 'month', 'Mensual'], ['year', 'Anual']]} set={setPeriod} />}>
        <div className="chart-legend"><span><i className="legend-income" />Ingresos</span><span><i className="legend-expense" />Gastos</span></div>
        <div className="bar-chart" aria-label="Gráfico de ingresos y gastos por mes">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={series} margin={{ top: 7, right: 7, left: 0, bottom: 0 }} barGap={4}>
              <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="3 4" />
              <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} tickMargin={11} />
              <YAxis width={49} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 10 }} tickFormatter={v => compactMoney(v, currency)} tickCount={5} />
              <Tooltip formatter={(n, name) => [money(Number(n), currency, 2), name]} cursor={{ fill: 'var(--hover)' }} contentStyle={tooltipStyle} />
              <Bar name="Ingresos" dataKey="income" fill="var(--chart-primary)" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
              <Bar name="Gastos" dataKey="expense" fill="var(--chart-secondary)" radius={[4, 4, 0, 0]} maxBarSize={26} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      <Panel title="Distribución de activos" subtitle="Valor consolidado por tipo" className="distribution-panel">
        {distribution.length ? <>
          <div className="donut">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart><Pie data={distribution} dataKey="value" nameKey="name" innerRadius={57} outerRadius={76} paddingAngle={3} stroke="none" startAngle={90} endAngle={-270} isAnimationActive={false}>
                {distribution.map(item => <Cell key={item.name} fill={item.color} />)}
              </Pie><Tooltip formatter={(n, name) => [money(Number(n), currency, 2), name]} contentStyle={tooltipStyle} /></PieChart>
            </ResponsiveContainer>
            <div className="donut-label"><span>Total de activos</span><strong>{money(snapshot.assets, currency)}</strong></div>
          </div>
          <div className="distribution-legend">{distribution.map(item => <div key={item.name}><span><i style={{ backgroundColor: item.color }} />{item.name}</span><strong>{numberText(item.value / snapshot.assets * 100, 1)}%</strong></div>)}</div>
        </> : <Empty text="Agrega cuentas o inversiones para ver tus activos." />}
      </Panel>
    </div>
    <CategoryTrend state={state} currency={currency} months={months} now={now} />
    <div className="dashboard-bottom">
      <Panel title="Movimientos recientes" subtitle="Últimas operaciones del período" className="recent-panel"
        action={<button type="button" className="text-button" onClick={openMovements}>Ver todos <ArrowRight size={15} /></button>}>
        <MovementList movements={transactionRows} state={state} onView={viewMovement} />
      </Panel>
      <Panel title="Salud financiera" subtitle="Liquidez y solvencia" className="health-panel" action={<CircleDollarSign size={19} />}>
        <div className="health-grid">{health.map(item => <div className="health-row" key={item.label}>
          <span className="metric-icon green">{item.icon}</span><div><strong>{item.label}</strong><small>{item.detail}</small></div><b>{item.value}</b>
        </div>)}</div>
      </Panel>
    </div>
  </>
}

function CategoryTrend({ state, currency, months, now }: { state: Finance; currency: Currency; months: string[]; now: string }) {
  const [kind, setKind] = useState<CategoryKind>('expense')
  const [selection, setSelection] = useState<Partial<Record<CategoryKind, string>>>({})
  const categories = state.categories.filter(category => category.kind === kind && category.id !== ids.savings)
  const firstDate = monthStart(months[0])
  const endDate = monthEnd(months[months.length - 1])
  const through = endDate < now ? endDate : now
  const recorded = new Set(state.journal.filter(movement => movement.date >= firstDate && movement.date <= through
    && resultEffect(movement)?.kind === kind).map(movement => movement.category))
  const category = categories.find(row => row.id === selection[kind])
    ?? categories.find(row => recorded.has(row.id)) ?? categories[0]
  const series = category ? months.filter(key => monthStart(key) <= now).map(month => {
    const end = monthEnd(month)
    const totals = results(state, monthStart(month), end < now ? end : now, currency, category.id)
    return { month, amount: totals[kind], missingRate: totals.missingRate }
  }) : []
  const total = series.reduce((sum, item) => sum + item.amount, 0)
  const hasRecorded = category && recorded.has(category.id)
  const label = kind === 'expense' ? 'Gastos' : 'Ingresos'
  const stroke = kind === 'expense' ? 'var(--negative)' : 'var(--positive)'

  return <Panel title="Evolución por categoría" subtitle={`${monthLabel(months[0])} a ${monthLabel(months[months.length - 1])}`} className="category-trend"
    action={<Tabs value={kind} values={[[ 'expense', 'Gastos'], ['income', 'Ingresos']]} set={setKind} />}>
    {category && <div className="category-trend-controls">
      <Field label={`Categoría de ${label.toLowerCase()}`}><Select value={category.id} onChange={event => setSelection({ ...selection, [kind]: event.target.value })}>
        {categories.map(row => <option key={row.id} value={row.id}>{row.name}{!row.active ? ' (inactiva)' : ''}</option>)}
      </Select></Field>
      {hasRecorded && <div className="category-trend-total"><small>Total del período</small><strong>{money(total, currency, 2)}</strong></div>}
    </div>}
    {!hasRecorded ? <Empty text="No hay movimientos de esta categoría en el período." /> : <>
      {series.some(row => row.missingRate) && <p className="notice">Los importes omiten movimientos sin una tasa USD/DOP para su fecha.</p>}
      <div className="bar-chart" aria-label={`${label} mensuales de ${category.name}`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <LineChart data={series} margin={{ top: 8, right: 14, left: 2, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="3 4" />
            <XAxis dataKey="month" tickFormatter={value => monthLabel(value, true)} tickLine={false} axisLine={false}
              tick={{ fill: 'var(--muted)', fontSize: 11 }} tickMargin={10} minTickGap={14} padding={{ left: 6, right: 6 }} />
            <YAxis width={49} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 10 }}
              tickFormatter={value => compactMoney(value, currency)} tickCount={5} />
            <Tooltip formatter={value => [money(Number(value), currency, 2), label]} labelFormatter={value => monthLabel(String(value))} contentStyle={tooltipStyle} />
            <Line name={label} dataKey="amount" type="linear" stroke={stroke} strokeWidth={2.5} dot={{ r: 3, fill: stroke }} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="category-trend-details">
        <summary>Ver importes por mes</summary>
        <table aria-label={`Importes mensuales de ${category.name}`}>
          <thead><tr><th scope="col">Mes</th><th scope="col" className="text-right">{label}</th></tr></thead>
          <tbody>{series.map(row => <tr key={row.month}><td>{monthLabel(row.month)}</td><td className="text-right">{money(row.amount, currency, 2)}</td></tr>)}</tbody>
        </table>
      </details>
    </>}
  </Panel>
}

export const tooltipStyle = { background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--ink)', fontSize: 12 }
