import { ChevronDown } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { expensesByCategory, money, monthEnd, monthLabel, monthStart, numberText, resultEffect, results } from './finance'
import type { ExpenseSource } from './finance'
import { ids } from './model'
import type { Category, CategoryKind, Currency, Finance } from './model'
import { compactMoney, Empty, Field, Panel, PeriodPicker, Select, Tabs, tooltipStyle } from './ui'

const palette = ['#416dc1', '#468a80', '#b77552', '#8b6cb1', '#548bb6', '#be6982', '#a38337', '#607396', '#3e9c9e', '#ae5e58', '#7467ca', '#758146']
const expensePreviewCount = 6

type ExpenseCategory = Category & { color: string }
type TrendPoint = { month: string; amount: number; missingRate: boolean; amounts?: ReturnType<typeof expensesByCategory> }
interface ReportProps {
  state: Finance
  currency: Currency
  now: string
}

const monthCutoff = (month: string, now: string) => {
  const end = monthEnd(month)
  return end < now ? end : now
}

export function CategoryReports({ state, currency, months, month, setMonth, now }: ReportProps & {
  months: string[]; month: string; setMonth: (month: string) => void;
}) {
  const expenses: ExpenseCategory[] = state.categories.filter(row => row.kind === 'expense' && row.id !== ids.savings)
    .map((row, index) => ({ ...row, color: palette[index % palette.length] }))
  expenses.push({ id: '', name: 'Sin categoría', kind: 'expense', active: true, color: 'var(--soft)' })
  return <>
    <ExpenseSummary state={state} currency={currency} month={month} setMonth={setMonth} now={now} expenses={expenses} />
    <CategoryTrend state={state} currency={currency} months={months} now={now} expenses={expenses} />
  </>
}

function CategoryTrend({ state, currency, months, now, expenses }: ReportProps & { months: string[]; expenses: ExpenseCategory[] }) {
  const [kind, setKind] = useState<CategoryKind>('expense')
  const [expenseId, setExpenseId] = useState<string>()
  const [incomeId, setIncomeId] = useState<string>()
  const expenseSelect = useRef<HTMLSelectElement>(null)
  function chooseExpense(id: string) {
    setExpenseId(id)
    expenseSelect.current?.focus()
  }
  const reportedMonths = months.filter(month => monthStart(month) <= now)
  const monthly = kind === 'expense' ? reportedMonths.map(month => ({
    month, amounts: expensesByCategory(state, monthStart(month), monthCutoff(month, now), currency),
  })) : []
  const visibleExpenses = expenses.filter(row => monthly.some(month => (month.amounts.get(row.id)?.amount ?? 0) > 0))
  const expenseOptions = expenses.filter(row => row.id || monthly.some(month => month.amounts.has(row.id)))
  const incomeOptions = state.categories.filter(row => row.kind === 'income')
  const start = monthStart(months[0])
  const end = monthCutoff(months[months.length - 1], now)
  const recordedIncomes = kind === 'income' ? new Set(state.journal.filter(movement => movement.date >= start && movement.date <= end
    && resultEffect(movement)?.kind === 'income').map(movement => movement.category)) : undefined
  const category = kind === 'expense' ? expenseOptions.find(row => row.id === expenseId)
    : incomeOptions.find(row => row.id === incomeId) ?? incomeOptions.find(row => recordedIncomes?.has(row.id)) ?? incomeOptions[0]
  const stacked = kind === 'expense' && !category
  const series: TrendPoint[] = kind === 'expense' ? monthly.map(row => {
    const values = category ? [row.amounts.get(category.id)] : [...row.amounts.values()]
    return {
      ...row, amount: values.reduce((sum, value) => sum + (value?.amount ?? 0), 0),
      missingRate: values.some(value => value?.missingRate),
    }
  }) : category ? reportedMonths.map(month => {
    const totals = results(state, monthStart(month), monthCutoff(month, now), currency, category.id)
    return { month, amount: totals.income, missingRate: totals.missingRate }
  }) : []
  const total = series.reduce((sum, row) => sum + row.amount, 0)
  const missingRate = series.some(row => row.missingRate)
  const label = kind === 'expense' ? 'Gastos' : 'Ingresos'
  const selectedLabel = category?.name ?? 'Todas las categorías'
  const stroke = kind === 'expense' ? expenses.find(row => row.id === category?.id)?.color : 'var(--positive)'
  const margin = { top: 8, right: 14, left: 2, bottom: 0 }
  const grid = <CartesianGrid vertical={false} stroke="var(--grid)" strokeDasharray="3 4" />
  const xAxis = <XAxis dataKey="month" tickFormatter={value => monthLabel(value, true)} tickLine={false} axisLine={false}
    tick={{ fill: 'var(--muted)', fontSize: 11 }} tickMargin={10} minTickGap={14} padding={{ left: 6, right: 6 }} />
  const yAxis = <YAxis width={49} tickLine={false} axisLine={false} tick={{ fill: 'var(--muted)', fontSize: 10 }}
    tickFormatter={value => compactMoney(value, currency)} tickCount={5} />
  const tooltip = <Tooltip formatter={(value, name) => [money(Number(value), currency, 2), name]}
    labelFormatter={value => monthLabel(String(value))} contentStyle={tooltipStyle} />

  return <Panel title="Evolución por categoría" subtitle={`${monthLabel(months[0])} a ${monthLabel(months[months.length - 1])}`} className="category-trend"
    action={<Tabs value={kind} values={[[ 'expense', 'Gastos'], ['income', 'Ingresos']]} set={setKind} />}>
    <div className="category-trend-controls">
      {kind === 'expense' ? <Field label="Categoría de gastos"><Select ref={expenseSelect} value={category?.id ?? 'all'} onChange={event => setExpenseId(event.target.value === 'all' ? undefined : event.target.value)}>
        <option value="all">Todas las categorías</option>
        {expenseOptions.map(row => <option key={row.id} value={row.id}>{row.name}{!row.active ? ' (inactiva)' : ''}</option>)}
      </Select></Field> : category && <Field label="Categoría de ingresos"><Select value={category.id} onChange={event => setIncomeId(event.target.value)}>
        {incomeOptions.map(row => <option key={row.id} value={row.id}>{row.name}{!row.active ? ' (inactiva)' : ''}</option>)}
      </Select></Field>}
      {total > 0 && <div className="category-trend-total"><small>Total del período</small><strong>{money(total, currency, 2)}</strong></div>}
    </div>
    {missingRate && <p className="notice">Los importes omiten movimientos sin una tasa USD/DOP para su fecha.</p>}
    {total === 0 ? <Empty text={stacked ? 'No hay gastos con importe disponible en el período.' : 'No hay importes disponibles para esta categoría en el período.'} /> : <>
      <div className="bar-chart expense-trend-chart" aria-label={stacked ? 'Gastos mensuales en barras apiladas por categoría' : `${label} mensuales de ${selectedLabel}`}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {stacked ? <BarChart data={series} margin={margin}>
            {grid}{xAxis}{yAxis}{tooltip}
            {visibleExpenses.map(row => <Bar key={row.id} name={row.name}
              dataKey={(month: TrendPoint) => month.amounts?.get(row.id)?.amount}
              stackId="expenses" fill={row.color} maxBarSize={46} isAnimationActive={false}
              cursor="pointer" onClick={() => chooseExpense(row.id)} />)}
          </BarChart> : <LineChart data={series} margin={margin}>
            {grid}{xAxis}{yAxis}{tooltip}
            <Line name={label} dataKey="amount" type="linear" stroke={stroke} strokeWidth={2.5} dot={{ r: 3, fill: stroke }} isAnimationActive={false} />
          </LineChart>}
        </ResponsiveContainer>
      </div>
      {stacked && <div className="expense-legend" role="group" aria-label="Ver evolución de una categoría">
        {visibleExpenses.map(row => <button key={row.id} className="expense-legend-button" type="button" onClick={() => chooseExpense(row.id)}>
          <i style={{ background: row.color }} aria-hidden="true" />{row.name}
        </button>)}
      </div>}
      <details className="category-trend-details">
        <summary>Ver importes por mes</summary>
        <table aria-label={`Importes mensuales de ${selectedLabel}`}>
          <thead><tr><th scope="col">Mes</th><th scope="col" className="text-right">{label}</th></tr></thead>
          <tbody>{series.map(row => <tr key={row.month}><td>{monthLabel(row.month)}</td><td className="text-right">{money(row.amount, currency, 2)}</td></tr>)}</tbody>
        </table>
      </details>
    </>}
  </Panel>
}

function ExpenseSummary({ state, currency, month, setMonth, now, expenses }: ReportProps & {
  month: string; setMonth: (month: string) => void; expenses: ExpenseCategory[];
}) {
  const [source, setSource] = useState<ExpenseSource>('all')
  const [expanded, setExpanded] = useState(false)
  const listId = useId()
  const totals = expensesByCategory(state, monthStart(month), monthCutoff(month, now), currency, source)
  const breakdown = expenses.map(row => ({ ...row, amount: totals.get(row.id)?.amount ?? 0 }))
    .filter(row => row.amount > 0).sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, 'es'))
  const total = breakdown.reduce((sum, row) => sum + row.amount, 0)
  const visibleCategories = expanded ? breakdown : breakdown.slice(0, expensePreviewCount)
  return <Panel title="Resumen de gastos" subtitle={monthLabel(month)} className="expense-summary"
    action={<PeriodPicker value={month} onChange={setMonth} />}>
    <Tabs value={source} values={[[ 'all', 'Todos'], ['credit', 'Crédito'], ['accounts', 'Desde cuentas']]} set={setSource} />
    {[...totals.values()].some(row => row.missingRate) && <p className="notice">Los importes omiten movimientos sin una tasa USD/DOP para su fecha.</p>}
    {total === 0 ? <Empty text="No hay gastos con importe disponible para este mes y origen." /> :
      <div className="expense-summary-layout">
        <div className="donut expense-donut" aria-label="Distribución del gasto por categoría">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <PieChart>
              <Pie data={breakdown} dataKey="amount" nameKey="name" innerRadius={67} outerRadius={91} paddingAngle={2}
                stroke="none" startAngle={90} endAngle={-270} isAnimationActive={false}>
                {breakdown.map(row => <Cell key={row.id} fill={row.color} />)}
              </Pie>
              <Tooltip formatter={(value, name) => [money(Number(value), currency, 2), name]} contentStyle={tooltipStyle} />
            </PieChart>
          </ResponsiveContainer>
          <div className="donut-label"><span>Total gastado</span><strong>{money(total, currency, 2)}</strong></div>
        </div>
        <div className="expense-breakdown">
          <ul id={listId} className="expense-summary-list" aria-label="Gastos por categoría">
            {visibleCategories.map(row => {
              const percent = row.amount / total * 100
              return <li key={row.id}>
                <div className="expense-row-heading"><i style={{ background: row.color }} aria-hidden="true" /><span>{row.name}</span><strong>{money(row.amount, currency, 2)}</strong></div>
                <div className="expense-share"><span className="expense-share-track" aria-hidden="true"><i style={{ width: `${percent}%`, background: row.color }} /></span><small>{numberText(percent, 1)}%</small></div>
              </li>
            })}
          </ul>
          {breakdown.length > expensePreviewCount && <button type="button" className="button secondary expense-expand"
            aria-controls={listId} aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
            {expanded ? 'Mostrar las 6 principales' : `Ver todas las categorías (${breakdown.length})`}<ChevronDown size={16} aria-hidden="true" />
          </button>}
        </div>
      </div>}
  </Panel>
}
