import { Building2, Coins, Landmark, Wallet } from 'lucide-react'
import { money, monthEnd, monthLabel, monthOf, numberText, pensionBasisPoints, pensionCapSources, pensionSchedule, today } from './finance'
import type { Account } from './model'
import { Empty, Metric, Panel } from './ui'

const sipenLaw = 'https://sipen.gob.do/descarga/marco-legal_2020_02_20200211042852.pdf'
const percent = (points: number) => `${numberText(points / 100, 2)}%`

export function PensionReport({ account, month, editReturn }: { account: Account; month: string; editReturn: (month: string) => void }) {
  const baseMonth = monthOf(account.opened)
  const report = pensionSchedule(account, monthEnd(month))
  if (month < baseMonth && !report.rows.length) return <Panel title="Fondo de pensiones"><Empty text="No hay un saldo registrado hasta el mes seleccionado." /></Panel>
  const current = report.rows.find(row => row.month === month)
  const contribution = current?.contribution
  const capSource = pensionCapSources.find(row => row.from <= month)
  const amount = (value: number | undefined) => value === undefined ? '—' : money(value, 'DOP', 2)
  const currentMonth = monthOf(today())
  const rows: Array<(typeof report.rows)[number] & { initial?: boolean }> = [...report.rows]
  if (month >= baseMonth && !rows.some(row => row.month === baseMonth)) {
    rows.push({ month: baseMonth, balance: account.pension?.openingBalance ?? 0, confirmed: true, salary: 0, initial: true })
  }
  rows.sort((a, b) => b.month.localeCompare(a.month))

  return <>
    <div className="four-metrics pension-metrics">
      <Metric title={current?.confirmed || month < baseMonth ? 'Saldo según AFP' : current ? 'Saldo estimado al cierre' : 'Saldo inicial'} value={amount(report.balance)}
        icon={<Wallet size={19} />} featured foot={monthLabel(month)} />
      <Metric title="Aporte del trabajador" value={amount(contribution?.employee)} icon={<Coins size={19} />}
        foot={`${percent(pensionBasisPoints.employee)} de la base cotizable`} />
      <Metric title="Aporte del empleador" value={amount(contribution?.employer)} icon={<Building2 size={19} />} color="lilac"
        foot={`${percent(pensionBasisPoints.employer)} de la base cotizable`} />
      <Metric title="Aporte obligatorio al fondo" value={amount(current?.mandatory)} icon={<Landmark size={19} />} color="blue"
        foot={`${percent(pensionBasisPoints.individual)} de la base cotizable`} />
    </div>
    <Panel title="Rendimiento, aportes y saldos por mes" subtitle="Selecciona un mes en la tabla para actualizar su registro.">
      <div className="pension-basis">
        <span>Rendimiento neto <strong className={(current?.netReturn ?? 0) < 0 ? 'negative' : 'positive'}>{amount(current?.netReturn)}</strong></span>
        <span>Sueldo del mes <strong>{amount(current?.salary)}</strong></span>
        <span>Base para los aportes <strong>{amount(contribution?.base)}</strong></span>
        {capSource && <a className="text-button" href={capSource.url} target="_blank" rel="noreferrer">Tope TSS {amount(capSource.cap)}</a>}
        <a className="text-button" href={sipenLaw} target="_blank" rel="noreferrer">Ley 13-20</a>
      </div>
      {report.incomplete && <p className="notice">La proyección omite aportes de meses anteriores a febrero de 2024. Puedes registrar un saldo de la AFP posterior a esos meses.</p>}
      <div className="table-scroll schedule-table"><table>
        <thead><tr><th scope="col">Mes</th><th scope="col" className="text-right">Saldo</th><th scope="col" className="text-right">Rendimiento</th>
          <th scope="col">Estado del saldo</th><th scope="col" className="text-right">Obligatorio</th><th scope="col" className="text-right">Voluntarios y otros</th>
          <th scope="col" className="text-right">Egresos</th><th scope="col" className="text-right">Trabajador</th><th scope="col" className="text-right">Empleador</th></tr></thead>
        <tbody>
        {rows.map(row => <tr key={row.month}>
          <td>{row.month <= currentMonth ? <button type="button" className="text-button" onClick={() => editReturn(row.month)}>{monthLabel(row.month)}</button> : monthLabel(row.month)}</td>
          <td className="text-right no-wrap"><strong>{amount(row.balance)}</strong></td>
          <td className="text-right no-wrap">{amount(row.netReturn)}</td>
          <td><span className={`badge ${row.confirmed ? 'green' : ''}`}>{row.initial ? 'Saldo inicial' : row.confirmed ? 'Según AFP' : row.mandatory !== undefined ? 'Estimado' : 'Sin tope registrado'}</span></td>
          <td className="text-right no-wrap">{amount(row.mandatory)}</td>
          <td className="text-right no-wrap">{amount(row.voluntary)}</td>
          <td className="text-right no-wrap">{amount(row.withdrawals)}</td>
          <td className="text-right no-wrap">{amount(row.contribution?.employee)}</td>
          <td className="text-right no-wrap">{amount(row.contribution?.employer)}</td>
        </tr>)}
        </tbody>
      </table></div>
    </Panel>
  </>
}
