import { ArrowDownLeft, ArrowDownRight, ArrowLeftRight, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, CircleDollarSign, CreditCard, House, Menu, MoreHorizontal, PiggyBank, Plus, ShoppingBag, Wallet, X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import type { PropsWithChildren, ReactNode, SelectHTMLAttributes } from 'react'
import { accountFor, addMonths, dayLabel, money, monthOf, monthStart, movementCurrency, today } from './finance'
import { movementLabels } from './model'
import type { Currency, Finance, Movement } from './model'

export function PageHeading({ title, subtitle, actions }: { title: string; subtitle: string; actions?: ReactNode }) {
  return <div className="page-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{actions && <div className="heading-actions">{actions}</div>}</div>
}

export function PeriodPicker({ value, onChange }: { value: string; onChange: (m: string) => void }) {
  return <div className="period-picker">
    <button type="button" className="icon-button" aria-label="Mes anterior" onClick={() => onChange(addMonths(value, -1))}><ChevronLeft size={17} /></button>
    <label><CalendarDays size={16} /><input aria-label="Mes y año" type="month" min="1900-01" max="2200-12" value={value} onChange={e => e.target.validity.valid && e.target.value && onChange(e.target.value)} /></label>
    <button type="button" className="icon-button" aria-label="Mes siguiente" onClick={() => onChange(addMonths(value, 1))}><ChevronRight size={17} /></button>
  </div>
}

export function Panel({ title, subtitle, action, children, className = '' }: PropsWithChildren<{ title?: string; subtitle?: string; action?: ReactNode; className?: string }>) {
  return <section className={`panel ${className}`}>{title && <div className="panel-heading"><div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>{action}</div>}{children}</section>
}

export function Metric({ title, value, foot, icon, color = 'green' }: { title: string; value: string; foot: ReactNode; icon: ReactNode; color?: string }) {
  return <div className="metric panel"><span className={`metric-icon ${color}`}>{icon}</span><span className="metric-title">{title}</span><strong>{value}</strong><div className="metric-foot">{foot}</div></div>
}

export function Empty({ text, action }: { text: string; action?: ReactNode }) {
  return <div className="empty"><span className="metric-icon green"><Wallet size={19} /></span><p>{text}</p>{action}</div>
}

export function Tabs<T extends string>({ value, values, set }: { value: T; values: Array<[T, string]>; set: (v: T) => void }) {
  return <div className="tabs" aria-label="Seleccionar vista">{values.map(([key, label]) =>
    <button type="button" key={key} className={key === value ? 'active' : ''} aria-pressed={key === value} onClick={() => set(key)}>{label}</button>
  )}</div>
}

export function Field({ label, children, wide = false }: PropsWithChildren<{ label: string; wide?: boolean }>) {
  return <label className={`field ${wide ? 'wide' : ''}`}><span>{label}</span>{children}</label>
}

export function Select({ children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props}>{children}</select>
}

export function Numeric({ name, value, min = 0, max, step = '0.01', required = false }: {
  name: string; value?: number; min?: number; max?: number; step?: string; required?: boolean;
}) {
  return <input type="number" name={name} min={min} max={max} step={step} defaultValue={value} required={required} inputMode="decimal" />
}

export function DateInput({ min, name = 'date', value = today() }: { min?: string; name?: string; value?: string }) {
  return <input name={name} type="date" min={min} max={today()} required defaultValue={value} />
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

export function MovementList({ movements, state, onView }: { movements: Movement[]; state: Finance; onView?: (m: Movement) => void }) {
  if (!movements.length) return <Empty text="No hay movimientos en este período." />
  return <div className="table-scroll"><table className="movement-table">
    <thead><tr><th>Movimiento</th><th>Categoría</th><th>Fecha</th><th className="text-right">Importe</th>{onView && <th aria-label="Detalle" />}</tr></thead>
    <tbody>{movements.map(m => {
      const category = state.categories.find(c => c.id === m.category)
      const cashFlow = m.kind === 'expense' ? 'down' : m.kind === 'income' ? 'up' : ''
      return <tr key={m.id}><td><div className="movement-name"><MovementIcon movement={m} /><div><strong>{m.name}</strong><small>{accountFor(state, m.from ?? m.to)?.name}</small></div></div></td>
        <td>{category?.name ?? movementLabels[m.kind]}</td><td className="no-wrap">{dayLabel(m.date)}</td>
        <td className={`text-right no-wrap ${cashFlow === 'up' ? 'positive' : ''}`}><strong>{cashFlow === 'up' ? '+' : cashFlow === 'down' ? '−' : ''}{money(Math.abs(m.amount), movementCurrency(state, m), 2)}</strong></td>
        {onView && <td className="text-right"><button type="button" className="icon-button compact" onClick={() => onView(m)} aria-label={`Ver ${m.name}`}><MoreHorizontal size={18} /></button></td>}
      </tr>
    })}</tbody>
  </table></div>
}

export const FlowIcon = ({ positive }: { positive: boolean }) => positive ? <ArrowUpRight size={15} /> : <ArrowDownRight size={15} />
export const MenuIcon = Menu
export const currentMonth = () => monthOf(today())
export const defaultPeriodDate = (month: string) => month === currentMonth() ? today() : month < currentMonth() ? monthStart(month) : today()
