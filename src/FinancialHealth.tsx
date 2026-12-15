import { Activity, Scale, ShieldCheck, Wallet } from 'lucide-react'
import { addMonths, dayLabel, money, monthEnd, monthLabel, monthlyAverage, numberText, today, worth } from './finance'
import type { Currency, Finance } from './model'
import { PageHeading, Panel, PeriodPicker } from './ui'

function healthAt(state: Finance, currency: Currency, cutoff: string) {
  const snapshot = worth(state, currency, cutoff)
  const spending = monthlyAverage(state, cutoff, currency)
  return {
    ...snapshot,
    averageExpense: spending.expense,
    missingRate: snapshot.missingRate || spending.missingRate,
    coverage: spending.expense > 0 ? snapshot.cash / spending.expense : undefined,
    liquidity: snapshot.shortTerm > 0 ? snapshot.cash / snapshot.shortTerm : undefined,
    solvency: snapshot.liabilities > 0 ? snapshot.assets / snapshot.liabilities : undefined,
    debt: snapshot.assets > 0 ? snapshot.liabilities / snapshot.assets * 100 : undefined,
  }
}

const times = (value: number) => `${numberText(value, 2)}×`

export function FinancialHealth({ state, currency, month, setMonth }: {
  state: Finance; currency: Currency; month: string; setMonth: (month: string) => void
}) {
  const now = today()
  const end = monthEnd(month)
  const cutoff = end < now ? end : now
  const priorMonth = addMonths(month, -1)
  const priorEnd = monthEnd(priorMonth)
  const current = healthAt(state, currency, cutoff)
  const previous = priorEnd < cutoff ? healthAt(state, currency, priorEnd) : undefined
  const indicators = [
    {
      title: 'Cobertura de gastos', icon: ShieldCheck, color: 'green', value: current.coverage, prior: previous?.coverage,
      format: (value: number) => `${numberText(value)} meses`,
      detail: 'Meses de gastos que puedes cubrir con tu efectivo disponible.',
      inputs: [['Efectivo disponible', current.cash], ['Gasto promedio de hasta 3 meses anteriores', current.averageExpense]] as const,
    },
    {
      title: 'Liquidez corriente', icon: Wallet, color: 'blue', value: current.liquidity, prior: previous?.liquidity,
      format: times, detail: 'Efectivo disponible por cada unidad de deuda a corto plazo.',
      inputs: [['Efectivo disponible', current.cash], ['Pasivos a 12 meses', current.shortTerm]] as const,
    },
    {
      title: 'Solvencia', icon: Scale, color: 'lilac', value: current.solvency, prior: previous?.solvency,
      format: times, detail: 'Activos totales por cada unidad de deuda.',
      inputs: [['Activos totales', current.assets], ['Pasivos totales', current.liabilities]] as const,
    },
    {
      title: 'Endeudamiento', icon: Activity, color: 'peach', value: current.debt, prior: previous?.debt,
      format: (value: number) => `${numberText(value)}%`, detail: 'Porcentaje de tus activos que equivale a la deuda total.',
      inputs: [['Pasivos totales', current.liabilities], ['Activos totales', current.assets]] as const,
    },
  ]

  return <>
    <PageHeading title="Salud financiera" subtitle={`Indicadores al ${dayLabel(cutoff)} de ${cutoff.slice(0, 4)}`}
      actions={<PeriodPicker value={month} onChange={setMonth} />} />
    {current.missingRate && <p className="notice">Los indicadores omiten saldos o gastos sin tasa USD/DOP para su fecha.</p>}
    <div className="financial-health-grid">
      {indicators.map(({ title, icon: Icon, color, value, prior, format, detail, inputs }) => <Panel key={title} title={title}
        subtitle={detail} className="financial-health-card" action={<span className={`metric-icon ${color}`} aria-hidden="true"><Icon size={18} /></span>}>
        <div className="financial-health-value">
          <strong>{value === undefined ? '—' : format(value)}</strong>
          {prior !== undefined && !current.missingRate && !previous?.missingRate && <small>{monthLabel(priorMonth)} · {format(prior)}</small>}
        </div>
        <dl className="detail-grid">
          {inputs.map(([label, amount]) => <div key={label}><dt>{label}</dt><dd>{money(amount, currency, 2)}</dd></div>)}
        </dl>
      </Panel>)}
    </div>
  </>
}
