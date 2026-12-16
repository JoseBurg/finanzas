import { Activity, ArrowLeftRight, BookOpen, CalendarDays, ChartNoAxesCombined, ChevronRight, CircleHelp, CircleUserRound, CreditCard, FlaskConical, LayoutDashboard, Landmark, ListChecks, LogIn, LogOut, Menu, Moon, PanelLeftClose, PanelLeftOpen, Plus, RefreshCw, Settings, Sun, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { AccountHistory, Accounts } from './Accounts'
import { Budget } from './Budget'
import { Calendar } from './Calendar'
import type { CalendarItem } from './schedule'
import { Dashboard } from './Dashboard'
import { FinancialHealth } from './FinancialHealth'
import { PositionImport } from './PositionImport'
import { applyMarketPrices } from './market'
import { useMarketPrices } from './use-market-prices'
import { Debts, Portfolio } from './Portfolio'
import { AccountForm, CategoryForm, CreditCardForm, DeleteDialog, MovementDetail, MovementForm, MovementPicker, OccurrenceForm, PensionAccountForm, PensionAdjustmentForm, PriceForm, RuleForm, TargetForm } from './forms'
import type { Commit, MoveConfig } from './forms'
import { isCash, monthOf, numberText, rateFor, today } from './finance'
import type { Account, AccountKind, Category, CategoryKind, Currency, Finance, Movement, Occurrence, Rule } from './model'
import { emptyFinance, movementLabels, pensionAssetType } from './model'
import type { DeleteTarget } from './records'
import { defaultTransactionTaxRate, validTransactionTaxRate } from './transaction-tax'
import { loadCloud, loadDemo, saveCloud, saveDemo, supabase } from './persistence'
import { Add, Dialog, Field, MovementList, Numeric, PageHeading, Panel, PeriodPicker, Select, Tabs } from './ui'
import pulsoIcon from './assets/pulso-icon-128.png'

const generalSections = [
  { id: 'resumen', name: 'Resumen', icon: LayoutDashboard },
  { id: 'salud-financiera', name: 'Salud financiera', icon: Activity },
  { id: 'movimientos', name: 'Movimientos', icon: ArrowLeftRight },
  { id: 'cuentas', name: 'Cuentas y tarjetas', icon: CreditCard },
  { id: 'presupuesto', name: 'Presupuesto', icon: ListChecks },
  { id: 'calendario', name: 'Calendario', icon: CalendarDays },
] as const
const assetSections = [
  { id: 'deudas', name: 'Deudas', icon: Landmark },
  { id: 'inversiones', name: 'Inversiones', icon: ChartNoAxesCombined },
] as const
const sections = [
  ...generalSections, ...assetSections,
  { id: 'configuracion', name: 'Configuración', icon: Settings },
] as const
type Section = (typeof sections)[number]['id']
type Modal =
  | { type: 'move-picker' }
  | { type: 'move'; config: MoveConfig }
  | { type: 'show'; movement: Movement }
  | { type: 'account'; kind: AccountKind; existing?: Account; preset?: string }
  | { type: 'pension-adjustment'; account: Account; mode: 'salary' | 'return'; month: string }
  | { type: 'rule'; existing?: Rule; showInCalendar?: boolean }
  | { type: 'occurrence'; rule: Rule; month: string; occurrence?: Occurrence }
  | { type: 'target'; kind: CategoryKind; category?: string }
  | { type: 'category'; existing?: Category }
  | { type: 'price'; account?: Account }
  | { type: 'delete'; target: DeleteTarget }
  | { type: 'profile' }
  | { type: 'auth' }
  | { type: 'position-import' }
  | { type: 'help' }

function routeFromHash(): { section: Section; accountId?: string; budgetCategoryId?: string; budgetMonth?: string } {
  const hash = location.hash
  const account = /^#\/cuentas\/([^/]+)\/historial$/.exec(hash)
  if (account) {
    try { return { section: 'cuentas', accountId: decodeURIComponent(account[1]) } }
    catch { return { section: 'cuentas' } }
  }
  const budget = /^#\/presupuesto\/categoria\/([^/]+)\/((?:(?:19|20|21)\d{2}|2200)-(?:0[1-9]|1[0-2]))$/.exec(hash)
  if (budget) {
    try { return { section: 'presupuesto', budgetCategoryId: decodeURIComponent(budget[1]), budgetMonth: budget[2] } }
    catch { return { section: 'presupuesto' } }
  }
  return { section: sections.find(item => hash === `#/${item.id}`)?.id ?? 'resumen' }
}

function messageFrom(error: unknown) {
  return typeof error === 'object' && error && 'message' in error ? String(error.message) : 'Ocurrió un error al guardar los datos.'
}

function profileName(user?: User) {
  const metadata = user?.user_metadata ?? {}
  const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
  const givenName = text(metadata.given_name) || text(metadata.first_name)
  const familyName = text(metadata.family_name) || text(metadata.last_name)
  const fullName = [givenName, familyName].filter(Boolean).join(' ') || text(metadata.full_name) || text(metadata.name)
  return { givenName, familyName, fullName }
}

function readProfileName(form: FormData) {
  const givenName = String(form.get('given_name') ?? '').trim()
  const familyName = String(form.get('family_name') ?? '').trim()
  if (!givenName || !familyName || givenName.length > 60 || familyName.length > 60) return
  return { given_name: givenName, family_name: familyName, full_name: `${givenName} ${familyName}` }
}

function ProfileNameFields({ givenName, familyName }: { givenName?: string; familyName?: string }) {
  return <>
    <Field label="Nombre"><input name="given_name" autoComplete="given-name" defaultValue={givenName} maxLength={60} required /></Field>
    <Field label="Apellido"><input name="family_name" autoComplete="family-name" defaultValue={familyName} maxLength={60} required /></Field>
  </>
}

function useFinance() {
  const [demo, setDemo] = useState(loadDemo)
  const [cloud, setCloud] = useState<Finance>(emptyFinance)
  const [version, setVersion] = useState(0)
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(Boolean(supabase))
  const [cloudError, setCloudError] = useState('')
  const [refreshIndex, setRefreshIndex] = useState(0)
  const saving = useRef(false)
  const activeUser = useRef<string | undefined>(undefined)
  const user = session?.user.id
  const refresh = () => setRefreshIndex(i => i + 1)
  useEffect(() => {
    if (!supabase) return
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      const id = next?.user.id
      if (activeUser.current !== id) {
        activeUser.current = id
        setCloud(emptyFinance())
        setVersion(0)
        setLoading(Boolean(id))
        setCloudError('')
      } else if (!id) setLoading(false)
      setSession(next)
    })
    return () => data.subscription.unsubscribe()
  }, [])
  useEffect(() => {
    if (!user) return
    let disposed = false
    setLoading(true)
    setCloudError('')
    loadCloud().then(result => {
      if (disposed) return
      setCloud(result.data)
      setVersion(result.version)
    }).catch(error => {
      if (!disposed) setCloudError(messageFrom(error))
    }).finally(() => {
      if (!disposed) setLoading(false)
    })
    return () => { disposed = true }
  }, [user, refreshIndex])

  async function store(next: Finance) {
    if (saving.current) throw new Error('Ya hay un guardado en curso.')
    saving.current = true
    try {
      if (user) {
        if (loading || cloudError) throw new Error('Actualiza tus datos antes de guardar.')
        const newVersion = await saveCloud(next, version)
        if (activeUser.current !== user) return false
        setCloud(next)
        setVersion(newVersion)
      } else {
        saveDemo(next)
        setDemo(next)
      }
      return true
    } finally { saving.current = false }
  }
  return { state: session ? cloud : demo, session, loading, cloudError, refresh, store }
}

export function App() {
  const { state, session, loading, cloudError, refresh, store } = useFinance()
  const profile = profileName(session?.user)
  const initials = profile.fullName.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0] ?? '').join('').toLocaleUpperCase('es') || 'PF'
  const market = useMarketPrices(state.accounts, session?.user.id)
  const valued = applyMarketPrices(state, market.prices, today())
  const [{ section, accountId, budgetCategoryId, budgetMonth }, setRoute] = useState(routeFromHash)
  const activeAccount = state.accounts.find(account => account.id === accountId && (isCash(account) || account.kind === 'card'))
  const [month, setMonth] = useState(() => budgetMonth ?? monthOf(today()))
  const [currency, setCurrency] = useState<Currency>(() => localStorage.getItem('pulso-currency') === 'USD' ? 'USD' : 'DOP')
  const [dark, setDark] = useState(() => localStorage.getItem('pulso-theme') === 'dark')
  const [taxDefault, setTaxDefault] = useState(() => {
    const saved = Number(localStorage.getItem('pulso-transaction-tax') ?? defaultTransactionTaxRate)
    return validTransactionTaxRate(saved) ? saved : defaultTransactionTaxRate
  })
  const [mobile, setMobile] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => localStorage.getItem('pulso-sidebar-collapsed') === 'true')
  const [modal, setModal] = useState<Modal>()
  const [toast, setToast] = useState('')
  useEffect(() => {
    const handler = () => {
      const next = routeFromHash()
      setRoute(next)
      if (next.budgetMonth) setMonth(next.budgetMonth)
      setMobile(false)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', handler)
    return () => window.removeEventListener('hashchange', handler)
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    localStorage.setItem('pulso-theme', dark ? 'dark' : 'light')
  }, [dark])
  useEffect(() => { localStorage.setItem('pulso-currency', currency) }, [currency])
  useEffect(() => { localStorage.setItem('pulso-sidebar-collapsed', String(sidebarCollapsed)) }, [sidebarCollapsed])
  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(''), 3500)
    return () => window.clearTimeout(id)
  }, [toast])
  const go = (next: Section) => { location.hash = `/${next}`; setRoute({ section: next }); setMobile(false); window.scrollTo(0, 0) }
  const close = () => setModal(undefined)
  const commit: Commit = async (next, notice) => {
    if (!await store(next)) return false
    setToast(notice)
    return true
  }
  const deleteRecord = (target: DeleteTarget) => setModal({ type: 'delete', target })
  const viewMovement = (movement: Movement) => setModal({ type: 'show', movement })
  const accountActions = {
    addAccount: (kind: AccountKind, preset?: string) => setModal({ type: 'account', kind, preset }),
    editAccount: (existing: Account) => setModal({ type: 'account', kind: existing.kind, existing }),
    addMovement: (kind?: Movement['kind'], from?: string, to?: string) => setModal({ type: 'move', config: { kind, from, to } }),
  }
  const editMovement = (movement: Movement) => {
    if (movement.transactionTax) {
      const parent = state.journal.find(row => row.id === movement.transactionTax?.movement)
      if (parent) movement = parent
    }
    if (movement.kind === 'opening') {
      const account = state.accounts.find(row => row.id === movement.to)
      if (account) accountActions.editAccount(account)
      return
    }
    const occurrence = state.occurrences.find(row => row.movement === movement.id)
    const rule = occurrence && state.rules.find(row => row.id === occurrence.rule)
    const item = occurrence && rule ? { occurrence, rule, month: occurrence.month } : undefined
    setModal({ type: 'move', config: { existing: movement, item } })
  }
  const openCalendarItem = (item: CalendarItem) => {
    const source = item.source
    if (source.type === 'rule') {
      const movement = state.journal.find(row => row.id === source.occurrence?.movement)
      if (movement) viewMovement(movement)
      else if (item.status === 'skipped' || source.month > monthOf(today())) go('presupuesto')
      else setModal({ type: 'move', config: { item: source } })
      return
    }
    const prefills = {
      card: { kind: 'card_payment', to: source.account.id },
      debt: { kind: 'debt_payment', to: source.account.id },
      loan: { kind: 'loan_receipt', from: source.account.id },
    } as const
    setModal({ type: 'move', config: { ...prefills[source.type], suggestedName: item.name, suggestedAmount: item.amount } })
  }
  const openProfile = () => {
    setMobile(false)
    if (supabase) setModal({ type: session ? 'profile' : 'auth' })
    else go('configuracion')
  }
  const nav = sections.find(item => item.id === section)!
  const currentRate = rateFor(state, today())
  return <div className={sidebarCollapsed ? 'app sidebar-collapsed' : 'app'}>
    {mobile && <button className="mobile-scrim" type="button" aria-label="Cerrar menú" onClick={() => setMobile(false)} />}
    <aside id="pulso-sidebar" className={`sidebar ${mobile ? 'open' : ''}`}>
      <a className="brand" href="#/resumen" onClick={() => go('resumen')}>
        <img className="brand-symbol" src={pulsoIcon} width={44} height={44} alt="" /><span>Pulso<small>FINANZAS PERSONALES</small></span>
      </a>
      <button className="sidebar-profile" type="button" onClick={openProfile}>
        <span className="avatar" aria-hidden="true">{initials}</span>
        <strong>{profile.fullName || (session ? 'Mi cuenta' : 'Mi espacio')}</strong>
      </button>
      <nav className="navigation" aria-label="Navegación principal">
        <span className="nav-caption">GENERAL</span>
        {generalSections.map(({ id, name, icon: Icon }) => <a key={id} href={`#/${id}`} onClick={() => go(id)} aria-current={section === id ? 'page' : undefined}><Icon size={18} />{name}{section === id && <span />}</a>)}
        <span className="nav-caption section-caption">PATRIMONIO</span>
        {assetSections.map(({ id, name, icon: Icon }) => <a key={id} href={`#/${id}`} onClick={() => go(id)} aria-current={section === id ? 'page' : undefined}><Icon size={18} />{name}{section === id && <span />}</a>)}
      </nav>
      <div className="sidebar-bottom">
        <nav className="navigation" aria-label="Preferencias">
          <a href="#/configuracion" onClick={() => go('configuracion')} aria-current={section === 'configuracion' ? 'page' : undefined}><Settings size={18} />Configuración</a>
          <button type="button" onClick={() => setModal({ type: 'help' })}><CircleHelp size={18} />Ayuda</button>
        </nav>
      </div>
    </aside>
    <div className="workspace">
      <header className="topbar">
        <div className="breadcrumb">
          <button type="button" className="icon-button menu-toggle" aria-label="Abrir menú" aria-controls="pulso-sidebar" aria-expanded={mobile}
            onClick={() => setMobile(true)}><Menu size={21} /></button>
          <button type="button" className="icon-button desktop-menu-toggle" aria-label={sidebarCollapsed ? 'Mostrar menú' : 'Contraer menú'}
            title={sidebarCollapsed ? 'Mostrar menú' : 'Contraer menú'} aria-controls="pulso-sidebar" aria-expanded={!sidebarCollapsed}
            onClick={() => setSidebarCollapsed(value => !value)}>{sidebarCollapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}</button>
          {activeAccount ? <>
            <a href="#/cuentas">{nav.name}</a><ChevronRight size={14} /><strong className="account-breadcrumb">{activeAccount.name}</strong><ChevronRight size={14} /><span>Historial</span>
          </> : <><span>Mi espacio</span><ChevronRight size={14} /><strong>{nav.name}</strong></>}
        </div>
        <div className="top-actions">
          {!session && <span className="badge demo-badge"><FlaskConical size={13} />Demostración</span>}
          <label className="currency-select"><span className="sr-only">Moneda de visualización</span><Select value={currency} onChange={e => setCurrency(e.target.value as Currency)}><option>DOP</option><option>USD</option></Select></label>
          <button type="button" className="icon-button theme-toggle" onClick={() => setDark(!dark)} aria-label={dark ? 'Modo claro' : 'Modo oscuro'}>{dark ? <Sun size={18} /> : <Moon size={18} />}</button>
        </div>
      </header>
      <main className="content">
        {loading ? <div className="notice">Cargando datos…</div> : cloudError ? <Panel title="No se pudieron cargar tus datos">
          <p className="muted">{cloudError}</p><button className="button secondary" type="button" onClick={refresh}><RefreshCw size={16} />Actualizar datos</button>
        </Panel> : <>
          {section === 'resumen' && <Dashboard state={valued} currency={currency} month={month} setMonth={setMonth} openMovements={() => go('movimientos')} openCalendar={() => go('calendario')} viewMovement={viewMovement} />}
          {section === 'salud-financiera' && <FinancialHealth state={valued} currency={currency} month={month} setMonth={setMonth} />}
          {section === 'movimientos' && <Journal state={state} month={month} setMonth={setMonth} view={viewMovement} />}
          {section === 'cuentas' && (accountId ? <AccountHistory key={accountId} state={state} account={activeAccount} onView={viewMovement} />
            : <Accounts state={state} currency={currency} {...accountActions} />)}
          {section === 'presupuesto' && <Budget state={state} currency={currency} month={budgetMonth ?? month} setMonth={setMonth}
            categoryId={budgetCategoryId} viewMovement={viewMovement}
            newRule={() => setModal({ type: 'rule' })} editRule={existing => setModal({ type: 'rule', existing })}
            editItem={(rule, occurrence) => setModal({ type: 'occurrence', rule, month, occurrence })}
            confirm={(rule, occurrence) => setModal({ type: 'move', config: { item: { rule, month, occurrence } } })}
            target={(kind, category) => setModal({ type: 'target', kind, category })} />}
          {section === 'calendario' && <Calendar state={state} month={month} setMonth={setMonth}
            onNewRule={() => setModal({ type: 'rule', showInCalendar: true })} onOpen={openCalendarItem} />}
          {section === 'deudas' && <Debts state={state} {...accountActions} viewMovement={viewMovement} />}
          {section === 'inversiones' && <Portfolio state={valued} market={market} onImport={() => setModal({ type: 'position-import' })} currency={currency} month={month} setMonth={setMonth} {...accountActions}
            openSavings={() => go('cuentas')} adjustPension={(account, mode, selected = month) => setModal({ type: 'pension-adjustment', account, mode, month: selected })}
            price={account => setModal({ type: 'price', account })} viewMovement={viewMovement} />}
          {section === 'configuracion' && <Preferences state={state} user={session?.user} openRate={() => setModal({ type: 'price' })}
            openCategory={existing => setModal({ type: 'category', existing })} rate={currentRate} taxDefault={taxDefault}
            onTaxDefault={value => {
              localStorage.setItem('pulso-transaction-tax', String(value))
              setTaxDefault(value)
              setToast('Tasa de impuesto guardada.')
            }}
            accountAction={supabase ? <button type="button" className="button secondary" onClick={openProfile}>{session ? <CircleUserRound size={17} /> : <LogIn size={16} />}{session ? 'Mi cuenta' : 'Iniciar sesión'}</button> : undefined} />}
        </>}
      </main>
    </div>
    <button className="button primary movement-fab" type="button" aria-label="Nuevo movimiento" title="Nuevo movimiento" aria-haspopup="dialog"
      disabled={loading || Boolean(cloudError)} onClick={() => setModal({ type: 'move-picker' })}><Plus size={30} strokeWidth={2.4} aria-hidden="true" /></button>
    {modal?.type === 'move-picker' && <MovementPicker onClose={close} onChoose={accountActions.addMovement} />}
    {modal?.type === 'position-import' && <PositionImport state={state} commit={commit} onClose={close} />}
    {modal?.type === 'move' && <MovementForm state={state} config={modal.config} taxDefault={taxDefault} commit={commit} onClose={close} onDelete={deleteRecord} />}
    {modal?.type === 'show' && <MovementDetail state={state} movement={modal.movement} onClose={close} onEdit={() => editMovement(modal.movement)} onDelete={deleteRecord} />}
    {modal?.type === 'account' && (modal.kind === 'card'
      ? <CreditCardForm state={state} existing={modal.existing} commit={commit} onClose={close} onDelete={deleteRecord} />
      : modal.existing?.pension || modal.preset === pensionAssetType
        ? <PensionAccountForm state={state} existing={modal.existing} commit={commit} onClose={close} onDelete={deleteRecord} />
        : <AccountForm state={state} kind={modal.kind} existing={modal.existing} preset={modal.preset} commit={commit} onClose={close} onDelete={deleteRecord} />)}
    {modal?.type === 'pension-adjustment' && <PensionAdjustmentForm state={state} account={modal.account} mode={modal.mode} month={modal.month} commit={commit} onClose={close} />}
    {modal?.type === 'rule' && <RuleForm state={state} month={month} existing={modal.existing} showInCalendar={modal.showInCalendar} commit={commit} onClose={close} onDelete={deleteRecord} />}
    {modal?.type === 'occurrence' && <OccurrenceForm state={state} month={modal.month} rule={modal.rule} occurrence={modal.occurrence} commit={commit} onClose={close} onDelete={deleteRecord} />}
    {modal?.type === 'target' && <TargetForm state={state} month={budgetMonth ?? month} currency={currency} kind={modal.kind} category={modal.category} commit={commit} onClose={close} onDelete={deleteRecord} />}
    {modal?.type === 'category' && <CategoryForm state={state} existing={modal.existing} commit={commit} onClose={close} onDelete={deleteRecord} />}
    {modal?.type === 'price' && <PriceForm state={state} account={modal.account} commit={commit} onClose={close} onDelete={deleteRecord} />}
    {modal?.type === 'delete' && <DeleteDialog state={state} target={modal.target} commit={commit} onClose={close} />}
    {modal?.type === 'profile' && session && <Dialog title="Mi cuenta" onClose={close}>
      <div className="help-content">
        {profile.fullName && <strong>{profile.fullName}</strong>}
        <p>{session.user.email}</p>
        <div className="heading-actions">
          <button type="button" className="button secondary" onClick={() => { close(); go('configuracion') }}><CircleUserRound size={16} />Editar perfil</button>
          <button type="button" className="button secondary" onClick={() => { close(); refresh() }}><RefreshCw size={16} />Actualizar datos</button>
          <button type="button" className="button secondary" onClick={async () => {
            const result = await supabase?.auth.signOut()
            if (result?.error) setToast(messageFrom(result.error))
            else close()
          }}><LogOut size={16} />Cerrar sesión</button>
        </div>
      </div>
    </Dialog>}
    {modal?.type === 'auth' && <AuthDialog onClose={close} />}
    {modal?.type === 'help' && <Dialog title="Cómo se registran tus operaciones" onClose={close}><div className="help-content">
      <p><BookOpen size={17} /> Pulsa el botón <b>+</b> de la esquina inferior derecha y elige el tipo de movimiento que quieres registrar.</p>
      <p>Una compra con tarjeta cuenta como gasto. Su pago reduce el efectivo y el saldo de la tarjeta.</p>
      <p>El aporte a ahorro es una transferencia. En una cuota de deuda, los intereses y cargos forman el gasto.</p>
      <p>Registra tipos de cambio en Configuración y precios de mercado en Inversiones.</p>
    </div></Dialog>}
    {toast && <div className="toast" role="status"><span>{toast}</span><button type="button" className="icon-button" onClick={() => setToast('')} aria-label="Cerrar aviso"><X size={16} /></button></div>}
  </div>
}

function Journal({ state, month, setMonth, view }: { state: Finance; month: string; setMonth: (m: string) => void; view: (m: Movement) => void }) {
  const [filter, setFilter] = useState('')
  const [query, setQuery] = useState('')
  const normalized = query.trim().toLocaleLowerCase('es')
  const entries = state.journal.filter(m => monthOf(m.date) === month && (!filter || m.kind === filter)
    && (!normalized || m.name.toLocaleLowerCase('es').includes(normalized))).sort((a, b) => b.date.localeCompare(a.date))
  return <>
    <PageHeading title="Movimientos" subtitle="Consulta las operaciones registradas y el detalle de cada importe." actions={<PeriodPicker value={month} onChange={setMonth} />} />
    <Panel title="Diario de operaciones">
      <div className="journal-filters"><input value={query} placeholder="Buscar por concepto" aria-label="Buscar por concepto" onChange={e => setQuery(e.target.value)} />
        <Select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filtrar por tipo de movimiento"><option value="">Todos los tipos</option>
          {Object.entries(movementLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select></div>
      <MovementList movements={entries} state={state} onView={view} />
    </Panel>
  </>
}

function Preferences({ state, user, openRate, openCategory, accountAction, rate, taxDefault, onTaxDefault }: {
  state: Finance; openRate: () => void; openCategory: (c?: Category) => void; accountAction?: ReactNode; rate?: number
  user?: User; taxDefault: number; onTaxDefault: (value: number) => void
}) {
  const [tab, setTab] = useState<'expense' | 'income'>('expense')
  return <>
    <PageHeading title="Configuración" subtitle="Administra tu perfil, tus categorías y el tipo de cambio." actions={accountAction} />
    {user && <ProfilePreferences key={user.id} user={user} />}
    <Panel title="Tipo de cambio" subtitle="Conversión entre pesos dominicanos y dólares." className="settings-panel"
      action={<button className="button secondary" type="button" onClick={openRate}>Gestionar tasas</button>}>
      <strong>{rate ? `RD$\u00a0${numberText(rate, 4)} / US$\u00a01` : 'Sin tasa registrada'}</strong>
    </Panel>
    <Panel title="Impuesto a transacciones" subtitle="Tasa predeterminada en este dispositivo para pagos de tarjeta, cuotas de préstamo y transferencias.">
      <form className="tax-preference" onSubmit={event => {
        event.preventDefault()
        const rate = Number(new FormData(event.currentTarget).get('tax-rate'))
        if (validTransactionTaxRate(rate)) onTaxDefault(rate)
      }}>
        <Field label="Tasa predeterminada (%)"><Numeric name="tax-rate" value={taxDefault} max={100} required /></Field>
        <button type="submit" className="button primary">Guardar tasa</button>
      </form>
    </Panel>
    <Panel title="Categorías" subtitle="Las categorías inactivas conservan su historial." action={<Add secondary onClick={() => openCategory()}>Nueva categoría</Add>}>
      <div className="category-toolbar"><Tabs value={tab} values={[[ 'expense', 'Gastos'], ['income', 'Ingresos']]} set={setTab} /></div>
      <div className="rule-list">{state.categories.filter(c => c.kind === tab).map(c => <div className="rule-row" key={c.id}>
        <div><strong>{c.name}</strong> <span className={`badge ${c.active ? 'green' : ''}`}>{c.active ? 'Activa' : 'Inactiva'}</span></div>
        <button type="button" className="text-button" onClick={() => openCategory(c)}>Editar</button>
      </div>)}</div>
    </Panel>
  </>
}

function ProfilePreferences({ user }: { user: User }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !supabase) return
    const name = readProfileName(new FormData(event.currentTarget))
    setSaved(false)
    if (!name) return setError('Introduce tu nombre y apellido.')
    setError('')
    setBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ data: name })
      if (error) throw error
      setSaved(true)
    } catch (error) { setError(messageFrom(error)) } finally { setBusy(false) }
  }
  return <Panel title="Perfil" subtitle="Este nombre aparece debajo del logo de Pulso.">
    <form className="form-grid profile-form" onSubmit={save} onChange={() => setSaved(false)}>
      <ProfileNameFields {...profileName(user)} />
      <div className="form-actions">
        {error && <p className="form-error" role="alert">{error}</p>}
        {saved && <p className="form-tip" role="status">Perfil actualizado.</p>}
        <button type="submit" className="button primary" disabled={busy}>{busy ? 'Guardando…' : 'Guardar perfil'}</button>
      </div>
    </form>
  </Panel>
}

function AuthDialog({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  async function auth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || busy) return
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email')).trim()
    const password = String(form.get('password'))
    const name = mode === 'signup' ? readProfileName(form) : undefined
    if (mode === 'signup' && !name) return setError('Introduce tu nombre y apellido.')
    setError('')
    setNotice('')
    setBusy(true)
    try {
      const result = mode === 'login' ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname, data: name } })
      if (result.error) {
        const known: Record<string, string> = { invalid_credentials: 'El correo o la contraseña son incorrectos.', email_not_confirmed: 'Confirma el correo antes de iniciar sesión.',
          over_email_send_rate_limit: 'Se alcanzó el límite de correos. Intenta más tarde.', signup_disabled: 'El registro de cuentas está desactivado.',
          weak_password: 'Usa una contraseña más larga o compleja.' }
        setError(known[result.error.code ?? ''] ?? 'No se pudo completar la solicitud. Revisa el correo y la contraseña.')
      } else if (result.data.session) onClose()
      else setNotice('Revisa tu correo y abre el enlace de confirmación para activar tu cuenta.')
    } catch (err) { setError(messageFrom(err)) } finally { setBusy(false) }
  }
  return <Dialog title="Tu espacio privado" onClose={onClose}><form className="form-grid" onSubmit={auth}>
    <div className="wide"><Tabs value={mode} values={[[ 'login', 'Iniciar sesión'], ['signup', 'Crear cuenta']]} set={next => { setMode(next); setError(''); setNotice('') }} /></div>
    {mode === 'signup' && <ProfileNameFields />}
    <Field label="Correo electrónico" wide><input type="email" name="email" autoComplete="email" required /></Field>
    <Field label="Contraseña" wide><input type="password" name="password" minLength={mode === 'signup' ? 8 : 1} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required /></Field>
    {error && <p className="form-error wide" role="alert">{error}</p>}
    {notice && <p className="notice wide" role="status">{notice}</p>}
    <button className="button primary wide" type="submit" disabled={busy}><CircleUserRound size={17} />{busy ? 'Conectando…' : mode === 'login' ? 'Iniciar sesión' : 'Crear cuenta'}</button>
  </form></Dialog>
}
