import { ArrowDownLeft, ArrowDownRight, ArrowLeftRight, ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, CircleDollarSign, CreditCard, GripHorizontal, House, MoreHorizontal, PiggyBank, Plus, ShoppingBag, Wallet, X } from 'lucide-react'
import { cloneElement, useEffect, useId, useRef, useState } from 'react'
import type { ComponentProps, KeyboardEvent, MouseEvent, PointerEvent, PropsWithChildren, ReactElement, ReactNode } from 'react'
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

export function Field({ label, children, wide = false, description, descriptionAction }: {
  label: string; wide?: boolean; description?: string; descriptionAction?: ReactNode
  children: ReactElement<{ id?: string; 'aria-describedby'?: string }>
}) {
  const id = useId()
  const descriptionId = `${id}-description`
  return <div className={`field ${wide ? 'wide' : ''}`}>
    <label htmlFor={id}>{label}</label>
    {cloneElement(children, description ? { id, 'aria-describedby': descriptionId } : { id })}
    {description && <div className="field-detail">
      <small id={descriptionId} className="field-description">{description}</small>
      {descriptionAction}
    </div>}
  </div>
}

export function Select({ children, ...props }: ComponentProps<'select'>) {
  return <select {...props}>{children}</select>
}

export function Numeric({ id, name, value, inputValue, onValueChange, min = 0, max, step = '0.01', required = false, placeholder, 'aria-describedby': description }: {
  id?: string; name: string; value?: number; inputValue?: string; onValueChange?: (value: string) => void
  min?: number; max?: number; step?: string; required?: boolean; placeholder?: string; 'aria-describedby'?: string
}) {
  return <input id={id} type="number" name={name} min={min} max={max} step={step} value={inputValue}
    defaultValue={value} onChange={onValueChange && (event => onValueChange(event.target.value))}
    required={required} placeholder={placeholder} aria-describedby={description} inputMode="decimal" />
}

export function DateInput({ id, min, name = 'date', value = today() }: { id?: string; min?: string; name?: string; value?: string }) {
  return <input id={id} name={name} type="date" min={min} max={today()} required defaultValue={value} />
}

type DialogBounds = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>
type DialogGesture = 'move' | 'resize'
const dialogInset = 12
const measureDialog = (dialog: HTMLDialogElement): DialogBounds => {
  const { left, top, width, height } = dialog.getBoundingClientRect()
  return { left, top, width, height }
}
const fitDialog = (bounds: DialogBounds) => {
  const maxWidth = Math.max(1, window.innerWidth - 2 * dialogInset)
  const maxHeight = Math.max(1, window.innerHeight - 2 * dialogInset)
  const width = Math.min(maxWidth, Math.max(252, bounds.width))
  const height = Math.min(maxHeight, Math.max(196, bounds.height))
  return {
    width, height,
    left: Math.max(dialogInset, Math.min(bounds.left, window.innerWidth - width - dialogInset)),
    top: Math.max(dialogInset, Math.min(bounds.top, window.innerHeight - height - dialogInset)),
  }
}

export function Dialog({ title, onClose, children, adjustable = false, compactOnMobile = false, dismissOnBackdrop = !adjustable }: PropsWithChildren<{
  title: string; onClose: () => void; adjustable?: boolean; compactOnMobile?: boolean; dismissOnBackdrop?: boolean
}>) {
  const ref = useRef<HTMLDialogElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const [bounds, setBounds] = useState<DialogBounds>()
  const [keyboardViewport, setKeyboardViewport] = useState<{ top: number; height: number }>()
  const backdropStart = useRef(false)
  const gesture = useRef<{ kind: DialogGesture; id: number; x: number; y: number; initial: DialogBounds }>(undefined)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  useEffect(() => {
    if (!adjustable) return
    const fit = () => setBounds(previous => previous && fitDialog(previous))
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [adjustable])
  useEffect(() => {
    const viewport = window.visualViewport
    if (!compactOnMobile || !viewport) return

    const updateViewport = () => {
      const keyboardOpen = window.innerWidth <= 640 && Math.abs(viewport.scale - 1) < 0.05
        && window.innerHeight - viewport.height > 100
      setKeyboardViewport(keyboardOpen ? { top: viewport.offsetTop + 8, height: viewport.height - 16 } : undefined)
    }

    updateViewport()
    viewport.addEventListener('resize', updateViewport)
    viewport.addEventListener('scroll', updateViewport)
    return () => {
      viewport.removeEventListener('resize', updateViewport)
      viewport.removeEventListener('scroll', updateViewport)
    }
  }, [compactOnMobile])
  useEffect(() => {
    const body = bodyRef.current
    const focused = document.activeElement
    if (!keyboardViewport || !body || !focused || !body.contains(focused)) return
    const field = focused.getBoundingClientRect()
    const area = body.getBoundingClientRect()
    if (field.bottom > area.bottom - 6) body.scrollTop += field.bottom - area.bottom + 6
    else if (field.top < area.top + 6) body.scrollTop += field.top - area.top - 6
  }, [keyboardViewport])
  function adjust(kind: DialogGesture, initial: DialogBounds, x: number, y: number) {
    setBounds(fitDialog(kind === 'move'
      ? { ...initial, left: initial.left + x, top: initial.top + y }
      : { ...initial, width: initial.width + x, height: initial.height + y }))
  }
  function start(event: PointerEvent<HTMLElement>, kind: DialogGesture) {
    if (!adjustable || !ref.current || !event.isPrimary || event.button !== 0 || (event.target as Element).closest('[data-dialog-close]')) return
    gesture.current = { kind, id: event.pointerId, x: event.clientX, y: event.clientY, initial: measureDialog(ref.current) }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<HTMLElement>) {
    const active = gesture.current
    if (active?.id === event.pointerId) adjust(active.kind, active.initial, event.clientX - active.x, event.clientY - active.y)
  }
  function keyboard(event: KeyboardEvent<HTMLButtonElement>, kind: DialogGesture) {
    const deltas: Record<string, [number, number]> = { ArrowUp: [0, -16], ArrowDown: [0, 16], ArrowLeft: [-16, 0], ArrowRight: [16, 0] }
    const delta = deltas[event.key]
    if (!delta || !ref.current) return
    event.preventDefault()
    adjust(kind, measureDialog(ref.current), ...delta)
  }
  const pointerHandlers = { onPointerMove: move, onLostPointerCapture: () => { gesture.current = undefined } }
  function isBackdrop(event: PointerEvent<HTMLDialogElement> | MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return false
    const { left, top, right, bottom } = event.currentTarget.getBoundingClientRect()
    return event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom
  }
  return <dialog ref={ref} className={`dialog${adjustable ? ' dialog-adjustable' : ''}${compactOnMobile ? ' dialog-compact-mobile' : ''}`}
    aria-labelledby={titleId} onCancel={onClose} style={{
      ...(bounds ? { ...bounds, position: 'fixed', margin: 0, right: 'auto', bottom: 'auto' } : {}),
      ...(keyboardViewport ? { position: 'fixed', top: keyboardViewport.top, bottom: 'auto', maxHeight: keyboardViewport.height, marginBlock: 0 } : {}),
    }}
    onPointerDown={event => { backdropStart.current = dismissOnBackdrop && event.button === 0 && isBackdrop(event) }}
    onClick={event => {
      if (backdropStart.current && isBackdrop(event)) onClose()
      backdropStart.current = false
    }}>
    <div className="dialog-inner">
      <div className="dialog-heading" onPointerDown={event => start(event, 'move')} {...pointerHandlers}>
        <h2 id={titleId}>{title}</h2>
        {adjustable && <button type="button" className="icon-button dialog-move" title="Mover ventana" aria-label="Mover ventana"
          onKeyDown={event => keyboard(event, 'move')}><GripHorizontal size={20} aria-hidden="true" /></button>}
        <button type="button" className="icon-button" data-dialog-close onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
      </div>
      {adjustable ? <div ref={bodyRef} className="dialog-body">{children}</div> : children}
    </div>
    {adjustable && <button type="button" className="icon-button dialog-resize" title="Cambiar tamaño de ventana" aria-label="Cambiar tamaño de ventana"
      onPointerDown={event => start(event, 'resize')} onKeyDown={event => keyboard(event, 'resize')} {...pointerHandlers} />}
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
