import { CalendarClock, Check, ChevronDown, Edit3, Minus, PiggyBank, Target, Wallet } from 'lucide-react'
import { useId, useState } from 'react'
import { budgetCurrency, budgetRows, dayLabel, money, monthLabel, monthOf, movementCurrency, numberText, plannedItems, today } from './finance'
import type { CategoryKind, Currency, Finance, Movement, Occurrence, Rule } from './model'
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
  viewMovement: (movement: Movement) => void
}

type BudgetRow = ReturnType<typeof budgetRows>[number]

function categoryProgress(row: BudgetRow) {
  if (!row.hasBudget) return { fill: 0, label: row.kind === 'expense' ? 'Sin límite' : 'Sin meta' }
  if (!row.planned) return {
    fill: row.actual > 0 ? 100 : 0,
    label: row.actual > 0 && row.kind === 'expense' ? 'Límite excedido' : 'Meta en cero',
  }
  const used = row.actual / row.planned * 100
  if (row.kind === 'income') return { fill: Math.min(100, used), label: `${numberText(used)} % alcanzado` }
  if (used > 100) return { fill: 100, label: `${numberText(used - 100)} % de exceso` }
  return { fill: 100 - used, label: `${numberText(100 - used)} % disponible` }
}

export function Budget({ state, currency, month, setMonth, newRule, editRule, editItem, confirm, target, viewMovement }: BudgetProps) {
  const [type, setType] = useState<CategoryKind>('expense')
  const [expandedCategory, setExpandedCategory] = useState<string>()
  const detailsId = useId()
  const rows = budgetRows(state, month, currency)
  const matching = rows.filter(row => row.kind === type).sort((a, b) =>
    b.planned - a.planned || Number(b.hasBudget) - Number(a.hasBudget) || a.name.localeCompare(b.name, 'es'))
  const planned = matching.reduce((sum, row) => sum + row.planned, 0)
  const actual = matching.reduce((sum, row) => sum + row.actual, 0)
  const items = plannedItems(state, month)
  const future = month > monthOf(today())
  const hasBudget = matching.some(row => row.hasBudget)
  const remaining = planned - actual
  const scheduled = items.some(item => item.rule.calendar)
  return <>
    <PageHeading title="Presupuesto mensual" subtitle="Compara tus metas por categoría con lo que registras cada mes."
      actions={<PeriodPicker value={month} onChange={next => { setMonth(next); setExpandedCategory(undefined) }} />} />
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
      <div className="budget-toolbar"><Tabs value={type} values={[[ 'expense', 'Gastos y asignaciones'], ['income', 'Ingresos']]}
        set={next => { setType(next); setExpandedCategory(undefined) }} /></div>
      {matching.length ? <div className="budget-rows">{matching.map(row => {
        const balance = row.planned - row.actual
        const progress = categoryProgress(row)
        const over = type === 'expense' && row.hasBudget && balance < 0
        const expanded = expandedCategory === row.id
        const id = `${detailsId}-${encodeURIComponent(row.id)}`
        return <div className="budget-entry" key={row.id}>
          <button className="budget-row" type="button" aria-label={row.name} aria-describedby={`${id}-progress ${id}-amounts`} aria-expanded={expanded} aria-controls={id}
            onClick={() => setExpandedCategory(expanded ? undefined : row.id)}>
            <span className="budget-category"><strong>{row.name}</strong><ChevronDown size={15} aria-hidden="true" /></span>
            <span id={`${id}-progress`} className={`budget-progress${over ? ' over' : ''}`}>
              <i style={{ width: `${progress.fill}%` }} aria-hidden="true" />
              <strong>{progress.label}</strong>
            </span>
            <span id={`${id}-amounts`} className="budget-amounts">
              {row.hasBudget && <span>Presupuesto {money(row.planned, currency, 2)}</span>}
              <strong>Real {money(row.actual, currency, 2)}</strong>
              {type === 'expense' && row.hasBudget && <small className={over ? 'negative' : 'positive'}>
                {over ? 'Exceso' : 'Disponible'} · {money(Math.abs(balance), currency, 2)}
              </small>}
            </span>
          </button>
          <div id={id} className="budget-detail" hidden={!expanded}>
            {expanded && <>
              <div className="budget-detail-heading">
                <h3>Movimientos</h3>
                <button className="text-button" type="button" onClick={() => target(type, row.id)}
                  aria-label={`Editar ${type === 'expense' ? 'límite' : 'meta'} de ${row.name}`} title="Editar presupuesto">{row.name}</button>
              </div>
              {row.movements.length ? <ul className="budget-movements">
                {[...row.movements].sort((a, b) => b.movement.date.localeCompare(a.movement.date)).map(({ movement, amount, nativeAmount, nativeCurrency }) =>
                  <li key={movement.id}><button type="button" className="budget-movement" onClick={() => viewMovement(movement)}>
                    <span><strong>{movement.name}</strong><small>{dayLabel(movement.date)}</small></span>
                    <span><strong>{amount === undefined ? money(nativeAmount, nativeCurrency, 2) : money(amount, currency, 2)}</strong>
                      {amount === undefined && <small>Sin tasa para {currency}</small>}</span>
                  </button></li>)}
              </ul> : <Empty text="Esta categoría todavía no tiene movimientos en el mes." />}
            </>}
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
