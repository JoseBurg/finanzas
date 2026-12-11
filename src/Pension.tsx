import { Building2, Coins, Landmark, Wallet } from 'lucide-react'
import { money, monthEnd, monthLabel, monthOf, numberText, pensionBasisPoints, pensionCapSources, pensionSchedule } from './finance'
import type { Account } from './model'
import { Empty, Metric, Panel } from './ui'

const sipenLaw = 'https://sipen.gob.do/descarga/marco-legal_2020_02_20200211042852.pdf'
const percent = (points: number) => `${numberText(points / 100, 2)}%`

export function PensionReport({ account, month }: { account: Account; month: string }) {
  const baseMonth = monthOf(account.opened)
  if (month < baseMonth) return <Panel title="Fondo de pensiones"><Empty text="El mes seleccionado es anterior al saldo inicial de este fondo." /></Panel>
  const report = pensionSchedule(account, monthEnd(month))
  const current = report.rows.at(-1)
  const contribution = current?.contribution
  const capSource = pensionCapSources.find(row => row.from <= month)
  const amount = (value: number | undefined) => value === undefined ? '—' : money(value, 'DOP', 2)

  return <>
    <div className="four-metrics pension-metrics">
      <Metric title={current?.confirmed ? 'Saldo según AFP' : current ? 'Saldo estimado al cierre' : 'Saldo inicial'} value={amount(report.balance)}
        icon={<Wallet size={19} />} featured foot={monthLabel(month)} />
      <Metric title="Aporte del trabajador" value={amount(contribution?.employee)} icon={<Coins size={19} />}
        foot={`${percent(pensionBasisPoints.employee)} de la base cotizable`} />
      <Metric title="Aporte del empleador" value={amount(contribution?.employer)} icon={<Building2 size={19} />} color="lilac"
        foot={`${percent(pensionBasisPoints.employer)} de la base cotizable`} />
      <Metric title="Abono estimado al fondo" value={amount(contribution?.individual)} icon={<Landmark size={19} />} color="blue"
        foot={`${percent(pensionBasisPoints.individual)} de la base cotizable`} />
    </div>
    <Panel title="Aportes y saldos por mes" subtitle="Proyección según el sueldo cotizable y los saldos de tu AFP.">
      <div className="pension-basis">
        <span>Sueldo del mes <strong>{amount(current?.salary)}</strong></span>
        <span>Base para los aportes <strong>{amount(contribution?.base)}</strong></span>
        {capSource && <a className="text-button" href={capSource.url} target="_blank" rel="noreferrer">Tope TSS {amount(capSource.cap)}</a>}
        <a className="text-button" href={sipenLaw} target="_blank" rel="noreferrer">Ley 13-20</a>
      </div>
      {report.incomplete && <p className="notice">La proyección omite aportes de meses anteriores a febrero de 2024. Puedes registrar un saldo de la AFP posterior a esos meses.</p>}
      <div className="table-scroll schedule-table"><table>
        <thead><tr><th scope="col">Mes</th><th scope="col" className="text-right">Saldo</th><th scope="col">Estado del saldo</th><th scope="col" className="text-right">Trabajador</th><th scope="col" className="text-right">Empleador</th><th scope="col" className="text-right">Al fondo</th></tr></thead>
        <tbody>{[...report.rows].reverse().map(row => <tr key={row.month}>
          <td>{monthLabel(row.month)}</td><td className="text-right no-wrap"><strong>{amount(row.balance)}</strong></td>
          <td><span className={`badge ${row.confirmed ? 'green' : ''}`}>{row.confirmed ? 'Según AFP' : row.contribution ? 'Estimado' : 'Sin tope registrado'}</span></td>
          <td className="text-right no-wrap">{amount(row.contribution?.employee)}</td><td className="text-right no-wrap">{amount(row.contribution?.employer)}</td>
          <td className="text-right no-wrap">{amount(row.contribution?.individual)}</td>
        </tr>)}
        <tr><td>{monthLabel(baseMonth)}</td><td className="text-right no-wrap"><strong>{amount(account.pension?.openingBalance)}</strong></td>
          <td><span className="badge green">Saldo inicial</span></td><td className="text-right">—</td><td className="text-right">—</td><td className="text-right">—</td></tr>
        </tbody>
      </table></div>
    </Panel>
  </>
}
