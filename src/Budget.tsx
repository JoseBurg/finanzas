import { ArrowLeft, CalendarClock, Check, Edit3, Minus, PiggyBank, Target, Wallet } from 'lucide-react'
import { useState } from 'react'
import { budgetCurrency, budgetRows, dayLabel, money, monthLabel, monthOf, movementCurrency, numberText, plannedItems, today } from './finance'
import type { Category, CategoryKind, Currency, Finance, Movement, Occurrence, Rule } from './model'
import { Add, Empty, Metric, PageHeading, Panel, PeriodPicker, Tabs } from './ui'

export interface BudgetProps {
  state: Finance
  currency: Currency
  month: string
  categoryId?: string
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

function BudgetProgress({ row, currency }: { row: BudgetRow; currency: Currency }) {
  const balance = row.planned - row.actual
  const progress = categoryProgress(row)
  const over = row.kind === 'expense' && row.hasBudget && balance < 0
  const balanceLabel = row.kind === 'expense' ? (over ? 'Exceso' : 'Disponible') : (balance < 0 ? 'Sobre la meta' : 'Por alcanzar')
  return <div className="budget-progress-group">
    {row.hasBudget && <p className="budget-allocated"><span>Presupuesto</span><strong>{money(row.planned, currency, 2)}</strong></p>}
    <div className={`budget-progress${over ? ' over' : ''}`}>
      <i style={{ width: `${progress.fill}%` }} aria-hidden="true" />
      <strong>{progress.label}</strong>
    </div>
    {row.hasBudget && <p className={`budget-balance ${over ? 'negative' : 'positive'}`}>
      <span>{balanceLabel}</span><strong>{money(Math.abs(balance), currency, 2)}</strong>
    </p>}
  </div>
}

function BudgetCategoryDetail({ category, row, currency, month, onBack, target, viewMovement }: {
  category?: Category; row?: BudgetRow; currency: Currency; month: string
  onBack: () => void; target: BudgetProps['target']; viewMovement: BudgetProps['viewMovement']
}) {
  const back = <a className="button secondary" href="#/presupuesto" onClick={onBack}><ArrowLeft size={16} />Presupuesto</a>
  if (!category) return <Panel title="Categoría no disponible" action={back} />
  const detail = row ?? { ...category, planned: 0, actual: 0, hasBudget: false, movements: [] }
  const movements = [...detail.movements].sort((a, b) => b.movement.date.localeCompare(a.movement.date))
  return <>
    <PageHeading title={category.name} subtitle={monthLabel(month)} actions={<>
      {back}
      <button type="button" className="button secondary" onClick={() => target(category.kind, category.id)}>
        {category.kind === 'expense' ? 'Editar límite' : 'Editar meta'}
      </button>
    </>} />
    <Panel><BudgetProgress row={detail} currency={currency} /></Panel>
    <Panel title="Movimientos">
      {movements.length ? <ul className="budget-movements">
        {movements.map(({ movement, amount, nativeAmount, nativeCurrency }) =>
          <li key={movement.id}><button type="button" className="budget-movement" onClick={() => viewMovement(movement)}>
            <span><strong>{movement.name}</strong><small>{dayLabel(movement.date)}</small></span>
            <span><strong>{amount === undefined ? money(nativeAmount, nativeCurrency, 2) : money(amount, currency, 2)}</strong>
              {amount === undefined && <small>Sin tasa para {currency}</small>}</span>
          </button></li>)}
      </ul> : <Empty text="Esta categoría todavía no tiene movimientos en el mes." />}
    </Panel>
  </>
}

export function Budget({ state, currency, month, categoryId, setMonth, newRule, editRule, editItem, confirm, target, viewMovement }: BudgetProps) {
  const [type, setType] = useState<CategoryKind>('expense')
  const rows = budgetRows(state, month, currency)
  if (categoryId) {
    const category = state.categories.find(row => row.id === categoryId)
    return <BudgetCategoryDetail category={category} row={rows.find(row => row.id === categoryId)} currency={currency} month={month}
      onBack={() => { if (category) setType(category.kind) }} target={target} viewMovement={viewMovement} />
  }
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
      actions={<PeriodPicker value={month} onChange={setMonth} />} />
    <div className="section-toolbar">
      <span className={`badge ${future ? 'warning' : 'green'}`}><CalendarClock size={14} />{future ? 'Proyección' : month === monthOf(today()) ? 'Mes actual' : 'Histórico'} · {monthLabel(month)}</span>
      <Add onClick={() => target(type)}>{type === 'expense' ? 'Nuevo límite' : 'Nueva meta'}</Add>
    </div>
    <div className="three-metrics">
      <Metric title={type === 'expense' ? 'Gastos y asignaciones previstos' : 'Ingresos previstos'} value={money(planned, currency)} icon={<Target size={19} />} foot="Total de las categorías" />
      <Metric title={type === 'expense' ? 'Gastos y asignaciones registrados' : 'Ingresos registrados'} value={money(actual, currency)} icon={<PiggyBank size={19} />} color="lilac" foot="De movimientos del mes" />
      <Metric title={!hasBudget ? 'Diferencia del presupuesto' : type === 'expense'
        ? remaining >= 0 ? 'Disponible del presupuesto' : 'Exceso del presupuesto'
        : remaining > 0 ? 'Ingresos por alcanzar' : 'Ingresos sobre la meta'}
        value={hasBudget ? money(Math.abs(remaining), currency) : '—'} icon={<Wallet size={19} />}
        color={type === 'expense' && hasBudget && remaining < 0 ? 'peach' : 'blue'} foot={hasBudget ? 'Total del mes' : 'Agrega una meta por categoría'} />
    </div>
    <Panel title="Presupuesto por categoría" subtitle="Los aportes a ahorro y las cuotas completas se muestran como asignaciones del presupuesto.">
      <div className="budget-toolbar"><Tabs value={type} values={[[ 'expense', 'Gastos y asignaciones'], ['income', 'Ingresos']]}
        set={setType} /></div>
      {matching.length ? <div className="budget-rows">{matching.map(row =>
        <div className="budget-row" key={row.id}>
          <a className="budget-category" href={`#/presupuesto/categoria/${encodeURIComponent(row.id)}/${month}`}>{row.name}</a>
          <BudgetProgress row={row} currency={currency} />
        </div>)}</div> : <Empty text="Aún no hay presupuesto ni movimientos en estas categorías." />}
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
