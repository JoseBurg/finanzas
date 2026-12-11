import { ArrowDownLeft, ArrowDownRight, ArrowLeftRight, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, CircleDollarSign, CreditCard, House, MoreHorizontal, PiggyBank, Plus, ShoppingBag, Wallet, X } from 'lucide-react'
import { cloneElement, useEffect, useId, useRef } from 'react'
import type { ComponentProps, PropsWithChildren, ReactElement, ReactNode } from 'react'
import { accountFor, addMonths, dayLabel, journalEffects, money, movementCurrency, numberText, today } from './finance'
import { movementLabels } from './model'
import type { Account, Currency, Finance, Movement } from './model'

export const tooltipStyle = { background: 'var(--panel)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--ink)', fontSize: 12 }

export function compactMoney(value: number, currency: Currency) {
  if (value === 0) return '0'
  return Math.abs(value) >= 100000 ? `${numberText(value / 100000, 1)} mil` : money(value, currency)
}

export function PageHeading({ title, subtitle, actions }: { title: string; subtitle: string; actions?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{actions && <div className="heading-actions">{actions}</div>}</div>
}

const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const years = Array.from({ length: 301 }, (_, i) => 1900 + i)

export function PeriodPicker({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  const [year, month] = value.split('-')
  return <div className="period-picker" role="group" aria-label="Mes y año del período">
    <button type="button" className="icon-button" aria-label="Mes anterior" disabled={value === '1900-01'} onClick={() => onChange(addMonths(value, -1))}><ChevronLeft size={17} /></button>
    <CalendarDays size={16} className="period-icon" aria-hidden="true" />
    <select aria-label="Mes" value={month} onChange={e => onChange(`${year}-${e.target.value}`)}>
      {months.map((name, i) => <option key={name} value={String(i + 1).padStart(2, '0')}>{name}</option>)}
    </select>
    <select aria-label="Año" value={year} onChange={e => onChange(`${e.target.value}-${month}`)}>
      {years.map(yearValue => <option key={yearValue} value={yearValue}>{yearValue}</option>)}
    </select>
    <button type="button" className="icon-button" aria-label="Mes siguiente" disabled={value === '2200-12'} onClick={() => onChange(addMonths(value, 1))}><ChevronRight size={17} /></button>
  </div>
}

export function Panel({ title, subtitle, action, children, className = '' }: PropsWithChildren<{ title?: string; subtitle?: string; action?: ReactNode; className?: string }>) {
  return <section className={`panel ${className}`}>{title && <div className="panel-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>}{children}</section>
}

export function Metric({ title, value, foot, icon, color = 'green', featured = false }: { title: string; value: string; foot: ReactNode; icon: ReactNode; color?: string; featured?: boolean }) {
  return <div className={`metric ${featured ? 'worth-card' : 'panel'}`}>
    {featured && <><span className="worth-orbit orbit-a" /><span className="worth-orbit orbit-b" /><span className="worth-orbit orbit-c" /></>}
    <div className="metric-heading"><span className={`metric-icon ${featured ? '' : color}`} aria-hidden="true">{icon}</span><span className="metric-title">{title}</span></div>
    <strong>{value}</strong><div className="metric-foot">{foot}</div>
  </div>
}

export function Empty({ text, action }: { text: string; action?: ReactNode }) {
  return <div className="empty"><span className="metric-icon green"><Wallet size={19} /></span><p>{text}</p>{action}</div>
}

export function Tabs<T extends string>({ value, values, set }: { value: T; values: Array<[T, string]>; set: (v: T) => void }) {
  return <div className="tabs" aria-label="Seleccionar vista">{values.map(([key, label]) =>
    <button type="button" key={key} className={key === value ? 'active' : ''} aria-pressed={key === value} onClick={() => set(key)}>{label}</button>
  )}</div>
}

export function Field({ label, children, wide = false }: { label: string; wide?: boolean; children: ReactElement<{ id?: string }> }) {
  const id = useId()
  return <div className={`field ${wide ? 'wide' : ''}`}><label htmlFor={id}>{label}</label>{cloneElement(children, { id })}</div>
}

export function Select({ children, ...props }: ComponentProps<'select'>) {
  return <select {...props}>{children}</select>
}

export function Numeric({ id, name, value, min = 0, max, step = '0.01', required = false }: {
  id?: string; name: string; value?: number; min?: number; max?: number; step?: string; required?: boolean;
}) {
  return <input id={id} type="number" name={name} min={min} max={max} step={step} defaultValue={value} required={required} inputMode="decimal" />
}

export function DateInput({ id, min, name = 'date', value = today() }: { id?: string; min?: string; name?: string; value?: string }) {
  return <input id={id} name={name} type="date" min={min} max={today()} required defaultValue={value} />
}

export function Dialog({ title, onClose, children }: PropsWithChildren<{ title: string; onClose: () => void }>) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className="dialog" aria-labelledby={titleId} onCancel={onClose}
    onClick={event => { if (event.target === ref.current) onClose() }}>
    <div className="dialog-inner">
      <div className="dialog-heading"><h2 id={titleId}>{title}</h2><button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar"><X size={20} /></button></div>
      {children}
    </div>
  </dialog>
}

export const Add = ({ children, onClick, secondary = false }: PropsWithChildren<{ onClick: () => void; secondary?: boolean }>) =>
  <button type="button" className={secondary ? 'button secondary' : 'button primary'} onClick={onClick}><Plus size={17} />{children}</button>

export function MovementIcon({ movement }: { movement: Movement }) {
  if (movement.kind === 'income') return <span className="movement-icon green"><ArrowDownLeft size={17} /></span>
  if (movement.kind === 'expense') {
    if (movement.category === 'expense-1') return <span className="movement-icon lilac"><House size={17} /></span>
    if (movement.category === 'expense-8') return <span className="movement-icon sand"><ShoppingBag size={17} /></span>
    return <span className="movement-icon peach"><ArrowUpRight size={17} /></span>
  }
  if (movement.kind === 'card_payment') return <span className="movement-icon lilac"><CreditCard size={17} /></span>
  if (movement.kind === 'debt_payment' || movement.kind === 'loan_receipt') return <span className="movement-icon blue"><CircleDollarSign size={17} /></span>
  if (movement.category === 'expense-0') return <span className="movement-icon green"><PiggyBank size={17} /></span>
  return <span className="movement-icon blue"><ArrowLeftRight size={17} /></span>
}

const historyDate = new Intl.DateTimeFormat('es-DO', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' })

export function MovementList({ movements, state, onView, accounts }: { movements: Movement[]; state: Finance; onView?: (m: Movement) => void; accounts?: Account[] }) {
  if (!movements.length) return <Empty text={accounts ? 'No se encontraron movimientos para este historial.' : 'No hay movimientos en este período.'} />
  const scoped = new Map(accounts?.map(account => [account.id, account]))
  return <div className="table-scroll"><table className="movement-table">
    <thead><tr><th>Movimiento</th><th>Categoría</th><th>Fecha</th><th className="text-right">Importe</th>{onView && <th aria-label="Detalle" />}</tr></thead>
    <tbody>{movements.map(m => {
      const category = state.categories.find(c => c.id === m.category)
      const account = scoped.get(m.from ?? '') ?? scoped.get(m.to ?? '')
      const impact = account ? journalEffects(m).find(effect => effect.id === account.id)?.delta ?? 0 : undefined
      const sign = impact !== undefined ? Math.sign(impact) : m.kind === 'expense' ? -1 : m.kind === 'income' ? 1 : 0
      const related = account ? (m.from === account.id ? m.to : m.from) : m.from ?? m.to
      const relatedName = accountFor(state, related)?.name
      return <tr key={m.id}><td><div className="movement-name"><MovementIcon movement={m} /><div><strong>{m.name}</strong>{relatedName && <small>{relatedName}</small>}</div></div></td>
        <td>{category?.name ?? movementLabels[m.kind]}</td>
        <td className="no-wrap">{account ? historyDate.format(new Date(`${m.date}T12:00:00Z`)) : dayLabel(m.date)}</td>
        <td className={`text-right no-wrap ${sign > 0 ? 'positive' : ''}`}><strong>{sign > 0 ? '+' : sign < 0 ? '−' : ''}{money(Math.abs(impact ?? m.amount), account?.currency ?? movementCurrency(state, m), 2)}</strong></td>
        {onView && <td className="text-right"><button type="button" className="icon-button compact" onClick={() => onView(m)} aria-label={`Ver ${m.name}`}><MoreHorizontal size={18} /></button></td>}
      </tr>
    })}</tbody>
  </table></div>
}

export const FlowIcon = ({ positive }: { positive: boolean }) => positive ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />
