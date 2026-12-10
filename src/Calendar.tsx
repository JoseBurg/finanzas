import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarClock, ChevronRight } from 'lucide-react'
import { useMemo, useState } from 'react'
import { calendarDays, calendarItems, calendarUrgency } from './schedule'
import type { CalendarFlow, CalendarItem, CalendarUrgency } from './schedule'
import { dayGap, dayLabel, money, monthLabel, monthOf, today } from './finance'
import type { Finance } from './model'
import { Add, Empty, PageHeading, Panel, PeriodPicker, Tabs } from './ui'

const flows: Array<[CalendarFlow, string]> = [
  ['payment', 'Pagos y gastos'], ['income', 'Ingresos'], ['transfer', 'Transferencias'],
]
const filters: Array<['all' | CalendarFlow, string]> = [['all', 'Todos'], ...flows]
const tones: Array<{ id: CalendarUrgency; name: string; timing: string }> = [
  { id: 'urgent', name: 'Urgente', timing: 'Vencido o hasta 3 días' },
  { id: 'soon', name: 'Por vencer', timing: 'De 4 a 7 días' },
  { id: 'later', name: 'Programado', timing: 'Más de 7 días' },
]
const weekday = [['Lun', 'Lunes'], ['Mar', 'Martes'], ['Mié', 'Miércoles'], ['Jue', 'Jueves'], ['Vie', 'Viernes'], ['Sáb', 'Sábado'], ['Dom', 'Domingo']]
const dateFormatter = new Intl.DateTimeFormat('es-DO', { dateStyle: 'full', timeZone: 'UTC' })
const fullDate = (date: string) => dateFormatter.format(new Date(`${date}T12:00:00Z`))

interface CalendarProps {
  state: Finance
  month: string
  setMonth: (month: string) => void
  onNewRule: () => void
  onOpen: (item: CalendarItem) => void
}

function statusText(item: CalendarItem, now: string) {
  if (item.status === 'skipped') return 'Omitido'
  if (item.status === 'done') {
    if (item.flow === 'income') return 'Cobrado'
    if (item.source.type === 'card') return 'Cubierto'
    return 'Confirmado'
  }
  const days = dayGap(now, item.date)
  if (days < 0) return item.flow === 'income' ? 'Cobro vencido' : 'Vencido'
  if (days === 0) return 'Hoy'
  if (days === 1) return 'Mañana'
  return `En ${days} días`
}

function actionLabel(item: CalendarItem, now: string) {
  if (item.source.type === 'rule') {
    if (item.status === 'done') return 'Ver movimiento'
    if (item.status === 'skipped' || item.source.month > monthOf(now)) return 'Ver en presupuesto'
    if (item.source.rule.kind === 'expense') return 'Confirmar gasto'
    return item.flow === 'income' ? 'Registrar ingreso' : item.flow === 'transfer' ? 'Registrar transferencia' : 'Registrar pago'
  }
  if (item.status !== 'pending') return
  return item.flow === 'income' ? 'Registrar cobro' : 'Registrar pago'
}

function AgendaItem({ item, now, onOpen }: { item: CalendarItem; now: string; onOpen: (item: CalendarItem) => void }) {
  const tone = calendarUrgency(item, now) ?? 'neutral'
  const action = actionLabel(item, now)
  const Icon = item.flow === 'income' ? ArrowDownLeft : item.flow === 'transfer' ? ArrowLeftRight : ArrowUpRight
  return <li className={`calendar-agenda-item tone-${tone}`}>
    <span className={`movement-icon ${item.flow === 'income' ? 'green' : item.flow === 'transfer' ? 'lilac' : 'blue'}`}><Icon size={16} /></span>
    <div className="calendar-agenda-text">
      <strong>{item.name}</strong>
      <small>{dayLabel(item.date)} · {item.description}</small>
      <span className="calendar-status"><i />{statusText(item, now)}</span>
    </div>
    <div className="calendar-agenda-action">
      <strong>{money(item.amount, item.currency, 2)}</strong>
      {action && <button className="text-button" type="button" onClick={() => onOpen(item)} aria-label={`${action} · ${item.name}`} title={action}>
        <ChevronRight size={16} aria-hidden="true" />
      </button>}
    </div>
  </li>
}

export function Calendar({ state, month, setMonth, onNewRule, onOpen }: CalendarProps) {
  const now = today()
  const [flow, setFlow] = useState<'all' | CalendarFlow>('all')
  const [urgency, setUrgency] = useState<CalendarUrgency>()
  const [selected, setSelected] = useState<string>()
  const items = useMemo(() => calendarItems(state, month, now), [state, month, now])
  const byFlow = flow === 'all' ? items : items.filter(item => item.flow === flow)
  const matching = urgency ? byFlow.filter(item => calendarUrgency(item, now) === urgency) : byFlow
  const dates = calendarDays(month)
  const byDate = new Map<string, CalendarItem[]>()
  for (const item of matching) {
    const entries = byDate.get(item.date) ?? []
    entries.push(item)
    byDate.set(item.date, entries)
  }
  const selectedDay = selected && monthOf(selected) === month ? selected : undefined
  const agenda = selectedDay ? byDate.get(selectedDay) ?? [] : matching
  const changeMonth = (next: string) => {
    setMonth(next)
    setSelected(undefined)
    setUrgency(undefined)
  }

  return <>
    <PageHeading title="Calendario financiero" subtitle="Consulta tus pagos, gastos e ingresos programados y revisa qué vence primero."
      actions={<Add onClick={onNewRule}>Nueva partida fija</Add>} />

    <div className="section-toolbar calendar-toolbar">
      <Tabs value={flow} values={filters} set={setFlow} />
      <div className="heading-actions">
        <button type="button" className="button secondary" onClick={() => { changeMonth(monthOf(now)); setSelected(now) }}>Hoy</button>
        <PeriodPicker value={month} onChange={changeMonth} />
      </div>
    </div>

    <div className="calendar-traffic" role="group" aria-label="Semáforo de vencimientos">
      {tones.map(({ id, name, timing }) => {
        const count = byFlow.filter(item => calendarUrgency(item, now) === id).length
        return <button key={id} type="button" className={`calendar-traffic-card tone-${id}`} aria-pressed={urgency === id}
          onClick={() => { setUrgency(urgency === id ? undefined : id); setSelected(undefined) }}>
          <span className="calendar-traffic-dot" /><span className="calendar-traffic-copy"><strong>{name}</strong><small>{timing}</small></span>
          <span className="calendar-traffic-count">{count}</span>
        </button>
      })}
    </div>

    <div className="calendar-layout">
      <Panel title={monthLabel(month)} className="calendar-panel">
        <div className="calendar-grid">
          {weekday.map(([short, full]) => <span key={short} className="calendar-weekday" aria-label={full}>{short}</span>)}
          {dates.map(date => {
            const day = Number(date.slice(-2))
            if (monthOf(date) !== month) return <span className="calendar-day outside" key={date} aria-hidden="true">{day}</span>
            const entries = [...(byDate.get(date) ?? [])].sort((a, b) => Number(a.status !== 'pending') - Number(b.status !== 'pending'))
            const statuses = [...new Set(entries.map(item => calendarUrgency(item, now) ?? 'neutral'))]
            return <button key={date} type="button" className="calendar-day" aria-pressed={selectedDay === date} aria-current={date === now ? 'date' : undefined}
              aria-label={`${fullDate(date)}. ${entries.length} ${entries.length === 1 ? 'movimiento programado' : 'movimientos programados'}`}
              onClick={() => setSelected(selectedDay === date ? undefined : date)}>
              <span className="calendar-day-top"><b>{day}</b>{entries.length > 0 && <small>{entries.length}</small>}</span>
              <span className="calendar-mini-list" aria-hidden="true">
                {entries.slice(0, 2).map(item => <span key={item.id} className={`calendar-mini tone-${calendarUrgency(item, now) ?? 'neutral'}`}><i /><span>{item.name}</span></span>)}
              </span>
              {statuses.length > 0 && <span className="calendar-mobile-dots" aria-hidden="true">{statuses.map(tone => <i key={tone} className={`tone-${tone}`} />)}</span>}
            </button>
          })}
        </div>
      </Panel>

      <Panel title={selectedDay ? dayLabel(selectedDay) : 'Agenda del mes'} className="calendar-agenda"
        action={selectedDay ? <button type="button" className="text-button" onClick={() => setSelected(undefined)}>Ver todo el mes</button>
          : <CalendarClock size={18} aria-hidden="true" />}>
        <p className="sr-only" role="status">{agenda.length} {agenda.length === 1 ? 'movimiento' : 'movimientos'} {selectedDay ? `para el ${dayLabel(selectedDay)}` : 'en el mes'}</p>
        {!agenda.length && <Empty text={selectedDay ? 'No hay movimientos para este día con los filtros actuales.' : 'No hay movimientos programados con los filtros actuales.'} />}
        {flows.map(([key, label]) => {
          const entries = agenda.filter(item => item.flow === key)
            .sort((a, b) => Number(a.status !== 'pending') - Number(b.status !== 'pending') || a.date.localeCompare(b.date))
          if (!entries.length) return null
          return <section key={key} className="calendar-agenda-group">
            <h3>{label}</h3>
            <ul>{entries.map(item => <AgendaItem key={item.id} item={item} now={now} onOpen={onOpen} />)}</ul>
          </section>
        })}
      </Panel>
    </div>
  </>
}
