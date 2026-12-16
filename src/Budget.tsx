import { CalendarClock, Check, Edit3, Minus, PiggyBank, Target, Wallet } from 'lucide-react'
import { useState } from 'react'
import { budgetCurrency, budgetRows, dayLabel, money, monthLabel, monthOf, movementCurrency, plannedItems, today } from './finance'
import type { CategoryKind, Currency, Finance, Occurrence, Rule } from './model'
import { Add, Empty, Metric, PageHeading, Panel, PeriodPicker, Tabs } from './ui'

export interface BudgetProps {
  state: Finance
  currency: Currency
  month: string
  setMonth: (month: string) => void
  newRule: () => void
  editRule: (rule: Rule) => void
  editItem: (rule: Rule, occurrence?: Occurrence) => void
  confirm: (rule: Rule, occurrence?: Occurrence) => void
  target: (kind: CategoryKind, category?: string) => void
}
export function Budget({ state, currency, month, setMonth, newRule, editRule, editItem, confirm, target }: BudgetProps) {
  const [type, setType] = useState<CategoryKind>('expense')
  const rows = budgetRows(state, month, currency)
  const matching = rows.filter(row => row.kind === type)
  const planned = matching.reduce((sum, row) => sum + row.planned, 0)
  const actual = matching.reduce((sum, row) => sum + row.actual, 0)
  const items = plannedItems(state, month)
  const future = month > monthOf(today())
  const hasBudget = matching.some(row => row.hasBudget)
  const remaining = planned - actual
  const scheduled = items.some(item => item.rule.calendar)
  return <>
    <PageHeading title="Presupuesto mensual" subtitle="Compara tus metas por categoría con lo que registras cada mes."
      actions={<PeriodPicker value={month} onChange={setMonth} />} />
    <div className="section-toolbar">
      <span className={`badge ${future ? 'warning' : 'green'}`}><CalendarClock size={14} />{future ? 'Proyección' : month === monthOf(today()) ? 'Mes actual' : 'Histórico'} · {monthLabel(month)}</span>
      <Add onClick={() => target(type)}>{type === 'expense' ? 'Nuevo límite' : 'Nueva meta'}</Add>
    </div>
    <div className="three-metrics">
      <Metric title={type === 'expense' ? 'Gastos y asignaciones previstos' : 'Ingresos previstos'} value={money(planned, currency)} icon={<Target size={19} />} foot="Total de las categorías" />
      <Metric title={type === 'expense' ? 'Gastos y asignaciones reales' : 'Ingresos reales'} value={money(actual, currency)} icon={<PiggyBank size={19} />} color="lilac" foot="De movimientos registrados" />
      <Metric title={!hasBudget ? 'Diferencia del presupuesto' : type === 'expense'
        ? remaining >= 0 ? 'Disponible del presupuesto' : 'Exceso del presupuesto'
        : remaining > 0 ? 'Ingresos por alcanzar' : 'Ingresos sobre la meta'}
        value={hasBudget ? money(Math.abs(remaining), currency) : '—'} icon={<Wallet size={19} />}
        color={type === 'expense' && hasBudget && remaining < 0 ? 'peach' : 'blue'} foot={hasBudget ? 'Total del mes' : 'Agrega una meta por categoría'} />
    </div>
    <Panel title="Presupuestado vs. real" subtitle="Los aportes a ahorro y las cuotas completas se muestran como asignaciones del presupuesto.">
      <div className="budget-toolbar"><Tabs value={type} values={[[ 'expense', 'Gastos y asignaciones'], ['income', 'Ingresos']]} set={setType} />
        <div className="chart-legend"><span><i className="legend-expense" />Presupuestado</span><span><i className="legend-income" />Real</span></div></div>
      {matching.length ? <div className="budget-rows">{matching.map(row => {
        const max = Math.max(row.planned, row.actual, 1)
        const balance = row.planned - row.actual
        return <div className="budget-row" key={row.id}>
          <button className="plain-button budget-category" type="button" onClick={() => target(type, row.id)} title="Editar meta"><strong>{row.name}</strong><Edit3 size={14} /></button>
          <div className="budget-bars" aria-label={`Presupuestado ${money(row.planned, currency, 2)}, real ${money(row.actual, currency, 2)}`}>
            <div style={{ width: `${row.planned / max * 100}%` }} /><div className={type === 'expense' && row.hasBudget && balance < 0 ? 'over' : ''} style={{ width: `${row.actual / max * 100}%` }} />
          </div>
          <div className="budget-amounts">
            <span>{row.hasBudget ? money(row.planned, currency, 2) : 'Sin meta'}</span>
            <strong>{money(row.actual, currency, 2)}</strong>
            {type === 'expense' && row.hasBudget && <small className={balance < 0 ? 'negative' : 'positive'}>
              {balance < 0 ? 'Exceso' : 'Disponible'} · {money(Math.abs(balance), currency, 2)}
            </small>}
          </div>
        </div>
      })}</div> : <Empty text="Aún no hay presupuesto ni movimientos en estas categorías." />}
    </Panel>
    <Panel title="Partidas del mes" subtitle="Importes recurrentes incluidos en la planificación mensual.">
      {items.length ? <div className="table-scroll"><table><thead><tr><th>Partida</th>{scheduled && <th>Fecha programada</th>}<th>Proyección</th><th>Importe confirmado</th><th>Estado</th><th>Acciones</th></tr></thead>
        <tbody>{items.map(({ rule, occurrence, date, planned: plannedAmount }) => {
          const confirmedEntry = state.journal.find(m => m.id === occurrence?.movement)
          const plannedCurrency = budgetCurrency(state, rule)
          return <tr key={rule.id}><td><strong>{rule.name}</strong><small>{state.categories.find(c => c.id === rule.category)?.name}</small></td>
            {scheduled && <td className="no-wrap">{rule.calendar ? dayLabel(date) : '—'}</td>}
            <td className="no-wrap">{money(plannedAmount, plannedCurrency, 2)}</td>
            <td className="no-wrap">{confirmedEntry ? money(confirmedEntry.amount, movementCurrency(state, confirmedEntry), 2) : '—'}</td>
            <td>{confirmedEntry ? <span className="badge green"><Check size={13} />Confirmada</span>
              : occurrence?.skipped ? <span className="badge"><Minus size={12} />Omitida</span>
                : <span className={`badge ${rule.calendar && !future ? 'warning' : ''}`}>{rule.calendar && !future ? 'Pendiente' : 'Presupuestada'}</span>}</td>
            <td><div className="row-actions">
              {confirmedEntry ? <button className="text-button" onClick={() => confirm(rule, occurrence)}>Editar real</button>
                : <><button className="text-button" onClick={() => editItem(rule, occurrence)}>Editar mes</button>
                  {rule.calendar && !future && !occurrence?.skipped && <button className="text-button" onClick={() => confirm(rule, occurrence)}>Confirmar</button>}</>}
            </div></td>
          </tr>
        })}</tbody></table></div> : <Empty text="Todavía no hay partidas fijas para este mes." />}
    </Panel>
    <Panel title="Reglas mensuales" subtitle="Los cambios de una regla se aplican desde el mes que elijas."
      action={<Add secondary onClick={newRule}>Nueva partida fija</Add>}>
      {state.rules.length ? <div className="rule-list">{state.rules.map(rule =>
        <div className="rule-row" key={rule.id}><div><strong>{rule.name}</strong><small>{rule.calendar ? `Día ${rule.day} · ` : ''}Desde {monthLabel(rule.start)}{rule.end ? ` · Hasta ${monthLabel(rule.end)}` : ''}</small></div>
          <button type="button" className="text-button" onClick={() => editRule(rule)}><Edit3 size={14} />Editar regla</button></div>)}</div>
        : <Empty text="Crea una regla para precargarla cada mes." />}
    </Panel>
  </>
}
