import { ArrowDownLeft, ArrowRightLeft, ArrowUpRight, ChevronRight, CreditCard, Edit3, Landmark, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { accountFor, addMonths, amount, balances, budgetCurrency, convert, inMonth, isCash, isLiability, isSecurity, isValuedAsset, money, monthEnd, monthOf, numberText, pensionSalary, pensionSchedule, positionCost, positionValue, quoteFor, rateFor, today, validateBalances, validateMovement } from './finance'
import { accountLabels, ids, movementLabels, pensionAssetType } from './model'
import type { Account, AccountKind, AssetClass, Category, CategoryKind, Currency, Finance, Movement, MovementKind, Occurrence, Rule, RuleKind } from './model'
import { cardAccounts, cardCredit } from './cards'
import { cardPaymentsThrough, pendingAtCut } from './schedule'
import { supportsTransactionTax, transactionTaxAmount, transactionTaxCategory, validTransactionTaxRate } from './transaction-tax'
import { removeRecord } from './records'
import type { DeleteTarget } from './records'
import { DateInput, Dialog, Field, Numeric, Select, Tabs } from './ui'
import { parsePensionStatements, pensionStatement, validPensionMonth } from './pension-statements'

export type Commit = (next: Finance, message: string) => Promise<boolean>
type Close = () => void
type Delete = (target: DeleteTarget) => void
const uid = () => crypto.randomUUID()
const value = (data: FormData, key: string) => String(data.get(key) ?? '').trim()
const optional = (data: FormData, key: string) => value(data, key) || undefined
const decimalInput = (cents?: number) => cents === undefined ? '' : String(cents / 100)
const n = (data: FormData, key: string) => Number(data.get(key) ?? 0)
const replace = <T,>(list: T[], row: T, matches: (item: T) => boolean) => list.some(matches) ? list.map(item => matches(item) ? row : item) : [...list, row]
const openingFor = (journal: Movement[], id?: string) => id ? journal.find(m => m.kind === 'opening' && m.to === id) : undefined

function withOpening(state: Finance, account: Account, amount: number, previous?: Movement) {
  if (!amount) return previous ? state.journal.filter(row => row.id !== previous.id) : state.journal
  const signed = isLiability(account) ? -amount : amount
  if (previous?.amount === signed) return state.journal
  const movement: Movement = {
    id: previous?.id ?? uid(), kind: 'opening', name: 'Saldo inicial', to: account.id, date: account.opened,
    amount: signed, fx: previous?.fx ?? rateFor(state, account.opened),
  }
  return replace(state.journal, movement, row => row.id === movement.id)
}

interface MoveConfig {
  kind?: MovementKind
  from?: string
  to?: string
  existing?: Movement
  suggestedName?: string
  suggestedAmount?: number
  item?: { rule: Rule; month: string; occurrence?: Occurrence }
}

const entering = ['expense', 'income', 'transfer', 'card_payment', 'debt_payment', 'loan_receipt', 'loan_issue'] as const
type NewMovementKind = typeof entering[number]
const movementOptions = {
  expense: { icon: ShoppingBag, color: 'blue' },
  income: { icon: ArrowDownLeft, color: 'green' },
  transfer: { icon: ArrowRightLeft, color: 'lilac' },
  card_payment: { icon: CreditCard, color: 'lilac' },
  debt_payment: { icon: Landmark, color: 'blue' },
  loan_receipt: { icon: ArrowDownLeft, color: 'green' },
  loan_issue: { icon: ArrowUpRight, color: 'blue' },
}
const groupedPayment = (kind: MovementKind) => kind === 'debt_payment' || kind === 'loan_receipt'
const categoryType = (kind: MovementKind) => kind === 'income' || kind === 'loan_receipt' ? 'income' : kind === 'transfer' || kind === 'expense' || kind === 'debt_payment' ? 'expense' : undefined
const categoryChoices = (state: Finance, kind: MovementKind, current?: string) => state.categories.filter(c => c.kind === categoryType(kind) && (c.active || c.id === current)
  && (kind === 'transfer' ? c.id === ids.savings : c.id !== ids.savings))
const categoryNameAvailable = (categories: Category[], kind: Category['kind'], name: string, existingId?: string) =>
  Boolean(name) && !categories.some(c => c.kind === kind && c.id !== existingId && c.name.toLocaleLowerCase('es') === name.toLocaleLowerCase('es'))
const sources = (state: Finance, kind: MovementKind) => state.accounts.filter(a => kind === 'loan_receipt'
  ? a.kind === 'loan' : isCash(a) || (kind === 'expense' && a.kind === 'card'))
const destinations = (state: Finance, kind: MovementKind, from?: Account) => state.accounts.filter(a => a.id !== from?.id &&
  (kind === 'card_payment' ? a.kind === 'card' : kind === 'debt_payment' ? a.kind === 'debt' && (!from || a.currency === from.currency)
    : kind === 'loan_issue' ? a.kind === 'loan' && (!from || a.currency === from.currency) : isCash(a) && (kind !== 'loan_receipt' || !from || a.currency === from.currency)))

function useSave(commit: Commit, onClose: Close) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function save(next: Finance, message: string) {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      if (await commit(next, message)) onClose()
    } catch (error) {
      setError(typeof error === 'object' && error && 'message' in error ? String(error.message) : 'No se guardaron los cambios.')
    } finally {
      setBusy(false)
    }
  }
  return { error, setError, busy, save }
}

function FormActions({ error, busy, button = 'Guardar', deleteLabel = 'Eliminar', onClose, onDelete }: {
  error: string; busy: boolean; button?: string; deleteLabel?: string; onClose: Close; onDelete?: Close
}) {
  return <div className="form-actions">
    {error && <p className="form-error" role="alert">{error}</p>}
    {onDelete && <button type="button" className="button danger delete-action" onClick={onDelete} disabled={busy}><Trash2 size={15} />{deleteLabel}</button>}
    <button type="button" className="button secondary" onClick={onClose}>Cancelar</button>
    <button type="submit" className="button primary" disabled={busy}>{busy ? 'Guardando…' : button}</button>
  </div>
}

const accountOptionOrder = new Intl.Collator('es-DO', { sensitivity: 'base', numeric: true })

function AccountOptions({ accounts }: { accounts: Account[] }) {
  const options = accounts.map(({ id, institution, name, currency }) => ({
    id, label: [institution.trim(), name, currency].filter(Boolean).join(' · '),
  })).sort((a, b) => accountOptionOrder.compare(a.label, b.label))

  return <><option value="">Selecciona una cuenta</option>{options.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}</>
}

function accountBalanceDescription(account: Account | undefined, current: Map<string, number>) {
  if (!account) return
  const balance = current.get(account.id) ?? 0
  if (account.kind === 'card') {
    if (account.limit === undefined) return 'Límite de crédito sin registrar'
    return `Crédito disponible · ${money(cardCredit(account, balance).available, account.currency, 2)}`
  }
  if (account.kind === 'debt' || account.kind === 'loan') return `Saldo pendiente · ${money(Math.abs(balance), account.currency, 2)}`
  return `Saldo actual · ${money(balance, account.currency, 2)}`
}

function CategoryOptions({ categories, optional: canSkip }: { categories: Category[]; optional?: boolean }) {
  return <><option value="">{canSkip ? 'Sin categoría' : 'Selecciona una categoría'}</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</>
}

function defaultConcept(kind: MovementKind, categories: Category[], category?: string) {
  return categories.find(row => row.id === category)?.name.trim() || movementLabels[kind]
}

export function MovementPicker({ onChoose, onClose }: { onChoose: (kind: NewMovementKind) => void; onClose: Close }) {
  return <Dialog adjustable dismissOnBackdrop title="Elige el tipo de movimiento" onClose={onClose}>
    <div className="movement-picker">
      {entering.map(kind => {
        const { icon: Icon, color } = movementOptions[kind]
        return <button type="button" key={kind} onClick={() => onChoose(kind)}>
          <span className={`movement-icon ${color}`} aria-hidden="true"><Icon size={17} /></span>
          <strong>{movementLabels[kind]}</strong>
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      })}
    </div>
  </Dialog>
}

export function MovementForm({ state, config, taxDefault, commit, onClose, onDelete }: {
  state: Finance; config: MoveConfig; taxDefault: number; commit: Commit; onClose: Close; onDelete: Delete
}) {
  const item = config.item
  const original = config.existing ?? state.journal.find(m => m.id === item?.occurrence?.movement)
  const originalTax = original && state.journal.find(row => row.transactionTax?.movement === original.id)
  const [applyTax, setApplyTax] = useState(original ? Boolean(originalTax) : true)
  const [taxRate, setTaxRate] = useState((originalTax?.transactionTax?.rate ?? taxDefault).toFixed(2))
  const [manualTax, setManualTax] = useState(originalTax?.transactionTax?.manual ? decimalInput(originalTax.amount) : '')
  const rule = item?.rule
  const [kind, setKind] = useState<MovementKind>(original?.kind ?? config.kind ?? rule?.kind ?? 'expense')
  const [source, setSource] = useState(original?.from ?? rule?.from ?? config.from ?? '')
  const [destination, setDestination] = useState(original?.to ?? rule?.to ?? config.to ?? '')
  const [cardAmount, setCardAmount] = useState<string>()
  const [debitAmount, setDebitAmount] = useState<string>()
  const [transferAmount, setTransferAmount] = useState<string>()
  const [debtAmounts, setDebtAmounts] = useState<Partial<Record<'principal' | 'interest' | 'fees', string>>>({})
  const [draftCategories, setDraftCategories] = useState<Category[]>([])
  const [selectedCategory, setSelectedCategory] = useState<string>()
  const [creatingCategory, setCreatingCategory] = useState(false)
  const [categoryName, setCategoryName] = useState('')
  const [categoryError, setCategoryError] = useState('')
  const [extraExpenses, setExtraExpenses] = useState<{ id: string; date: string }[]>([])
  const canBatch = kind === 'expense' && !original && !item
  const from = accountFor(state, source)
  const to = accountFor(state, destination)
  const now = today()
  const current = useMemo(() => balances(state, now), [state, now])
  const categoryKind = categoryType(kind)
  const withCategories = draftCategories.length ? { ...state, categories: [...state.categories, ...draftCategories] } : state
  const cat = original?.category ?? rule?.category ?? (kind === 'debt_payment' ? ids.loanPayment : kind === 'loan_receipt' ? ids.loanInterest : kind === 'income' && to?.kind === 'yield' ? ids.yieldInterest : undefined)
  const choices = categoryChoices(withCategories, kind, cat)
  const categoryId = choices.some(row => row.id === (selectedCategory ?? cat)) ? selectedCategory ?? cat : ''
  const earliest = [from?.opened, to?.opened, item ? `${item.month}-01` : undefined].filter(Boolean).sort().at(-1)
  const scheduled = item ? inMonth(item.month, item.rule.day) : now
  const [date, setDate] = useState(original?.date ?? (item && scheduled > now ? now : scheduled))
  const crossCurrency = !!from && !!to && from.currency !== to.currency
  const native = (kind === 'loan_receipt' ? to : from ?? to)?.currency ?? 'DOP'
  const suggestion = kind === config.kind ? config.suggestedAmount : undefined
  const planned = rule ? item?.occurrence?.amount ?? rule.amount : suggestion
  const paymentCard = kind === 'card_payment' && to?.kind === 'card' ? to : undefined
  const cutAmount = useMemo(() => {
    if (!paymentCard || !date || date > now) return 0
    const ledger = original ? { ...state, journal: state.journal.filter(row => row.id !== original.id) } : state
    return pendingAtCut(ledger, paymentCard, date)
  }, [paymentCard, date, now, original, state])
  const cardInput = {
    inputValue: cardAmount ?? decimalInput(original?.received ?? original?.amount ?? (rule && crossCurrency ? undefined : planned)),
    onValueChange: setCardAmount,
  }
  const debitInput = {
    inputValue: debitAmount ?? decimalInput(original?.amount ?? (rule ? planned : undefined)),
    onValueChange: setDebitAmount,
  }
  const suggestedInterest = kind === 'debt_payment' && to && planned
    ? Math.min(planned, Math.round(Math.max(0, -(balances(state, date).get(to.id) ?? 0)) * (to.apr ?? 0) / 1200)) : undefined
  const paymentInput = crossCurrency ? debitInput : cardInput
  const transferInput = { inputValue: transferAmount ?? decimalInput(original?.amount ?? planned), onValueChange: setTransferAmount }
  const debtPrincipal = original?.principal ?? (planned && suggestedInterest !== undefined ? planned - suggestedInterest : 0)
  const debtInterest = original?.interest ?? suggestedInterest ?? 0
  const debtFees = original?.fees ?? 0
  const principalInput = debtAmounts.principal ?? decimalInput(debtPrincipal)
  const interestInput = debtAmounts.interest ?? decimalInput(debtInterest)
  const feesInput = debtAmounts.fees ?? decimalInput(debtFees)
  const taxEligible = supportsTransactionTax(kind)
  const taxBase = kind === 'debt_payment' ? amount(principalInput) + amount(interestInput) + amount(feesInput)
    : amount(kind === 'card_payment' ? paymentInput.inputValue : transferInput.inputValue)
  const taxPreview = manualTax === '' ? transactionTaxAmount(taxBase, Number(taxRate)) : amount(manualTax)
  const [draftId] = useState(uid)
  const { error, setError, busy, save } = useSave(commit, onClose)
  function closeCategory() {
    setCreatingCategory(false)
    setCategoryName('')
    setCategoryError('')
  }
  function addCategory() {
    if (!categoryKind || kind === 'transfer') return
    const name = categoryName.trim()
    if (!categoryNameAvailable(withCategories.categories, categoryKind, name)) return setCategoryError('Introduce un nombre de categoría único.')
    if (categoryKind === 'expense' && name.toLocaleLowerCase('es') === 'ahorro') return setCategoryError('La categoría Ahorro se usa en transferencias.')
    const category: Category = { id: uid(), name, kind: categoryKind, active: true }
    setDraftCategories(rows => [...rows, category])
    setSelectedCategory(category.id)
    closeCategory()
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (creatingCategory && categoryName.trim()) return setCategoryError('Pulsa Usar categoría para agregarla al movimiento.')
    const values = new FormData(event.currentTarget)
    const category = categoryKind ? optional(values, 'category') : undefined
    const principal = amount(values.get('principal'))
    const interest = amount(values.get('interest'))
    const fees = amount(values.get('fees'))
    const total = groupedPayment(kind) ? principal + interest + fees : amount(values.get('amount'))
    const received = crossCurrency ? amount(values.get('received')) : undefined
    const exchange = received && from ? (from.currency === 'USD' ? received / total : total / received) : undefined
    const entry: Movement = {
      id: original?.id ?? draftId, date, kind,
      name: value(values, 'name') || rule?.name.trim() || defaultConcept(kind, choices, category),
      from: kind !== 'income' ? source || undefined : undefined,
      to: kind !== 'expense' ? destination || undefined : undefined,
      category,
      amount: total,
      ...(groupedPayment(kind) ? { principal, interest, fees } : {}),
      received,
      fx: crossCurrency ? exchange && exchange > 0 && exchange <= 100000 ? exchange : undefined
        : (original?.date === date ? original.fx : undefined) ?? rateFor(state, date),
    }
    if (item && monthOf(date) !== item.month) return setError('La confirmación debe tener una fecha dentro del mes de la partida.')
    const invalid = validateMovement(withCategories, entry)
    if (invalid) return setError(invalid)
    const next = { ...withCategories, journal: replace(state.journal, entry, row => row.id === entry.id) }
    if (taxEligible) {
      next.journal = next.journal.filter(row => row.transactionTax?.movement !== entry.id)
      if (applyTax) {
        const rate = Number(taxRate)
        const fee = manualTax === '' ? transactionTaxAmount(total, rate) : amount(manualTax)
        if (!validTransactionTaxRate(rate) || !Number.isSafeInteger(fee) || fee < 0 || !Number.isSafeInteger(total + fee)) {
          return setError('Revisa la tasa y el importe del impuesto.')
        }
        if (fee > 0) {
          const category = next.categories.find(row => row.kind === 'expense' && row.id === originalTax?.category)
            ?? next.categories.find(row => row.kind === 'expense' &&
            row.name.trim().toLocaleLowerCase('es') === transactionTaxCategory.toLocaleLowerCase('es'))
            ?? { id: uid(), name: transactionTaxCategory, kind: 'expense' as const, active: true }
          if (!next.categories.includes(category)) next.categories = [...next.categories, category]
          next.journal.push({
            id: originalTax?.id ?? uid(), date, kind: 'expense', name: transactionTaxCategory, category: category.id,
            from: entry.from, amount: fee, fx: entry.fx, transactionTax: { movement: entry.id, rate, manual: manualTax !== '' },
          })
        }
      }
    }
    const extras = canBatch ? extraExpenses : []
    for (const [index, expense] of extras.entries()) {
      const date = value(values, `date-${expense.id}`)
      const category = optional(values, `category-${expense.id}`)
      const row: Movement = {
        id: expense.id, date, kind: 'expense', from: source,
        name: value(values, `name-${expense.id}`) || defaultConcept('expense', choices, category),
        category, amount: amount(values.get(`amount-${expense.id}`)),
        fx: rateFor(state, date),
      }
      const invalid = validateMovement(next, row)
      if (invalid) return setError(`Gasto ${index + 2}. ${invalid}`)
      next.journal.push(row)
    }
    if (item && rule) {
      const occurrence: Occurrence = { month: item.month, rule: rule.id, movement: entry.id, amount: item.occurrence?.amount ?? rule.amount, removed: item.occurrence?.removed }
      next.occurrences = replace(state.occurrences, occurrence, row => row.rule === rule.id && row.month === item.month)
    }
    void save(next, original ? 'Movimiento actualizado.' : extras.length ? `${extras.length + 1} gastos registrados.` : 'Movimiento registrado.')
  }
  const batching = canBatch && extraExpenses.length > 0
  return <Dialog adjustable compactOnMobile onClose={onClose} title={original ? 'Editar movimiento' : item ? 'Confirmar partida fija' : batching ? 'Registrar gastos' : 'Nuevo movimiento'}>
    <form className="form-grid movement-form" data-kind={kind} onSubmit={submit}>
      {!rule && <Field label="Tipo de movimiento" wide><Select value={kind} disabled={!!original} onChange={e => {
        setKind(e.target.value as MovementKind); setSource(''); setDestination(''); setCardAmount(undefined); setDebitAmount(undefined)
        setTransferAmount(undefined); setDebtAmounts({}); setManualTax('')
        setSelectedCategory(undefined); closeCategory(); setError('')
      }}>{entering.map(k => <option key={k} value={k}>{movementLabels[k]}</option>)}</Select></Field>}
      {kind !== 'income' && <Field label="Cuenta de origen" description={accountBalanceDescription(from, current)}><Select className="movement-account-select" required value={source} onChange={e => {
        const account = accountFor(state, e.target.value)
        setSource(e.target.value)
        if (kind === 'card_payment' && from && from.currency !== account?.currency) setDebitAmount('')
        if (destination && !destinations(state, kind, account).some(a => a.id === destination)) setDestination('')
      }}>
        <AccountOptions accounts={sources(state, kind)} />
      </Select></Field>}
      {kind !== 'expense' && <Field label="Cuenta de destino"
        description={paymentCard ? `Pendiente al corte · ${money(cutAmount, paymentCard.currency, 2)}` : accountBalanceDescription(to, current)}
        descriptionAction={paymentCard && cutAmount > 0 && <button type="button" className="text-button field-action"
          onClick={() => { setCardAmount(decimalInput(cutAmount)); setError('') }}>Usar monto al corte</button>}>
        <Select className="movement-account-select" required value={destination} onChange={e => {
          setDestination(e.target.value)
          if (kind === 'card_payment') { setCardAmount(''); setDebitAmount('') }
        }}>
          <AccountOptions accounts={destinations(state, kind, from)} />
        </Select>
      </Field>}
      {batching && <p className="form-tip wide">Todos los gastos se cargarán a la cuenta de origen seleccionada.</p>}
      <Field label={batching ? 'Concepto del gasto 1 (opcional)' : 'Concepto (opcional)'} wide><input name="name" maxLength={100} defaultValue={original?.name ?? rule?.name ?? config.suggestedName} placeholder="Ej. Compra semanal" /></Field>
      {categoryKind && <div className="movement-category wide">
        <Field label="Categoría"><Select name="category" required={kind !== 'transfer'} value={categoryId}
          onChange={event => setSelectedCategory(event.target.value)}>
          <CategoryOptions categories={choices} optional={kind === 'transfer'} />
        </Select></Field>
        {kind !== 'transfer' && <button type="button" className="button secondary" aria-expanded={creatingCategory}
          onClick={() => creatingCategory ? closeCategory() : setCreatingCategory(true)}><Plus size={15} />Nueva categoría</button>}
      </div>}
      {creatingCategory && <div className="inline-category wide">
        <Field label="Nombre de la nueva categoría"><input autoFocus value={categoryName} maxLength={100} onChange={event => { setCategoryName(event.target.value); setCategoryError('') }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); addCategory() } }} /></Field>
        {categoryError && <p className="form-error" role="alert">{categoryError}</p>}
        <div className="inline-category-actions">
          <button type="button" className="button secondary" onClick={closeCategory}>Descartar</button>
          <button type="button" className="button primary" onClick={addCategory}>Usar categoría</button>
        </div>
        <p className="form-tip">La categoría se guardará con el movimiento.</p>
      </div>}
      <div className="form-grid movement-values wide">
        <Field label="Fecha"><input required type="date" value={date} min={earliest} max={item && monthEnd(item.month) < now ? monthEnd(item.month) : now} onChange={e => setDate(e.target.value)} /></Field>
        {groupedPayment(kind) ? <>
          <Field label={`${kind === 'loan_receipt' ? 'Capital devuelto' : 'Abono a capital'} (${native})`}><Numeric key={kind} name="principal" required
            {...(kind === 'debt_payment' ? { inputValue: principalInput, onValueChange: v => setDebtAmounts(row => ({ ...row, principal: v })) } : { value: (original?.principal ?? 0) / 100 })} /></Field>
          <Field label={`Interés ${kind === 'loan_receipt' ? 'cobrado' : 'pagado'} (${native})`}><Numeric key={kind} name="interest" required
            {...(kind === 'debt_payment' ? { inputValue: interestInput, onValueChange: v => setDebtAmounts(row => ({ ...row, interest: v })) } : { value: (original ? original.interest ?? 0 : planned ?? 0) / 100 })} /></Field>
          {kind === 'debt_payment' && <Field label={`Otros cargos (${native})`}><Numeric name="fees" inputValue={feesInput} onValueChange={v => setDebtAmounts(row => ({ ...row, fees: v }))} required /></Field>}
          <p className="form-tip wide">El importe total se calcula a partir del desglose.</p>
        </> : <Field label={`Importe (${native})`}><Numeric key={kind} name="amount" min={0.01} required
          {...(kind === 'card_payment' ? paymentInput : kind === 'transfer' ? transferInput : { value: original ? original.amount / 100 : planned && planned / 100 })} /></Field>}
        {crossCurrency && <Field label={`Importe recibido (${to.currency})`}><Numeric key={kind} name="received" min={0.01} required
          {...(kind === 'card_payment' ? cardInput : { value: original?.received ? original.received / 100 : undefined })} /></Field>}
      </div>
      {taxEligible && <div className="transaction-tax wide">
        <label className="check-row"><input type="checkbox" checked={applyTax} onChange={event => setApplyTax(event.target.checked)} />Agregar impuesto a transacciones</label>
        {applyTax && <>
          <div className="form-grid">
            <Field label="Tasa del impuesto (%)"><Numeric name="tax-rate" inputValue={taxRate} onValueChange={setTaxRate} max={100} required /></Field>
            <Field label={`Impuesto (${native})`} description="Déjalo vacío para calcularlo con la tasa."><Numeric name="tax-override" inputValue={manualTax} onValueChange={setManualTax}
              placeholder={decimalInput(taxPreview)} /></Field>
          </div>
          <div className="transaction-tax-total" aria-live="polite">
            <span>Impuesto <strong>{money(taxPreview, native, 2)}</strong></span>
            <span>Total a debitar <strong>{money(taxBase + taxPreview, native, 2)}</strong></span>
          </div>
        </>}
      </div>}
      {batching && extraExpenses.map((expense, index) => <fieldset className="form-grid expense-row wide" key={expense.id}>
        <legend>Gasto {index + 2}</legend>
        <Field label="Concepto (opcional)"><input name={`name-${expense.id}`} maxLength={100} placeholder="Ej. Combustible" /></Field>
        <Field label="Categoría"><Select name={`category-${expense.id}`} required><CategoryOptions categories={choices} /></Select></Field>
        <Field label="Fecha"><DateInput name={`date-${expense.id}`} min={earliest} value={expense.date} /></Field>
        <Field label={`Importe (${native})`}><Numeric name={`amount-${expense.id}`} min={0.01} required /></Field>
        <button type="button" className="icon-button wide" aria-label={`Quitar gasto ${index + 2}`}
          onClick={() => setExtraExpenses(rows => rows.filter(row => row.id !== expense.id))}><Trash2 size={16} /></button>
      </fieldset>)}
      {canBatch && <div className="batch-expense-actions wide">
        <button type="button" className="button secondary" onClick={() => setExtraExpenses(rows => [...rows, { id: uid(), date }])}><Plus size={15} />Añadir otro gasto</button>
        {batching && <span className="form-tip">{extraExpenses.length + 1} gastos en este registro</span>}
      </div>}
      {!state.accounts.length && <p className="form-tip wide">Crea una cuenta en Cuentas y tarjetas antes de registrar movimientos.</p>}
      <FormActions error={error} busy={busy} button={batching ? `Guardar ${extraExpenses.length + 1} gastos` : item && !original ? 'Confirmar partida' : 'Guardar movimiento'} onClose={onClose} onDelete={original ? () => onDelete({ type: 'movement', movement: original }) : undefined} />
    </form>
  </Dialog>
}

export function CreditCardForm({ state, existing, commit, onClose, onDelete }: { state: Finance; existing?: Account; commit: Commit; onClose: Close; onDelete: Delete }) {
  const { error, setError, busy, save } = useSave(commit, onClose)
  const siblings = existing ? cardAccounts(state.accounts, existing) : []
  const paired = siblings.length > 1
  const [mode, setMode] = useState<Currency | 'both'>(paired ? 'both' : existing?.currency ?? 'DOP')
  const [link, setLink] = useState('')
  const candidates = existing && mode === 'both' && !paired
    ? state.accounts.filter(account => account.kind === 'card' && !account.cardGroup && account.currency !== existing.currency)
    : []
  const linked = candidates.find(account => account.id === link)
  const currencies: Currency[] = mode === 'both' ? ['DOP', 'USD'] : [mode]
  const accountIn = (currency: Currency) => siblings.find(account => account.currency === currency) ?? (linked?.currency === currency ? linked : undefined)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = value(data, 'name')
    if (!name) return setError('Introduce un nombre.')
    const common = {
      name, institution: value(data, 'institution'), cut: n(data, 'cut'), due: n(data, 'due'),
      cardGroup: mode === 'both' ? existing?.cardGroup ?? uid() : undefined,
    }
    const next = { ...state }
    const now = today()
    for (const currency of currencies) {
      const old = accountIn(currency)
      const opening = amount(data.get(`opening-${currency}`))
      const limit = amount(data.get(`limit-${currency}`))
      if (!Number.isSafeInteger(opening) || opening < 0 || !Number.isSafeInteger(limit) || limit <= 0) {
        return setError(`Revisa el saldo inicial y el límite en ${currency}.`)
      }
      const opened = old?.opened ?? value(data, existing ? `opened-${currency}` : 'opened')
      const account: Account = { ...common, id: old?.id ?? uid(), kind: 'card', currency, opened, limit }
      next.journal = withOpening(next, account, opening, openingFor(next.journal, old?.id))
      const reported = optional(data, `statement-${currency}`)
      if (reported !== undefined) {
        const pending = amount(reported)
        const used = Math.max(0, -(balances(next, now).get(account.id) ?? 0))
        const unchanged = old && pendingAtCut(state, old, now) === pending
        if (!Number.isSafeInteger(pending) || pending < 0 || (!unchanged && pending > used)) {
          return setError(`El pendiente al corte en ${currency} debe estar entre cero y el balance utilizado.`)
        }
        account.cardStatement = unchanged ? old.cardStatement
          : { date: now, amount: pending, paid: cardPaymentsThrough(next, account, now) }
      }
      next.accounts = replace(next.accounts, account, row => row.id === account.id)
    }
    const balanceError = validateBalances(next)
    if (balanceError) return setError(balanceError)
    void save(next, linked ? 'Registros vinculados en una tarjeta.' : existing ? 'Tarjeta actualizada.' : 'Tarjeta registrada.')
  }

  return <Dialog adjustable onClose={onClose} title={existing ? 'Editar tarjeta de crédito' : 'Registrar tarjeta de crédito'}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Nombre" wide><input name="name" required maxLength={100} defaultValue={existing?.name} /></Field>
      <Field label="Institución (opcional)" wide><input name="institution" maxLength={100} defaultValue={existing?.institution} placeholder="Ej. Banco Santa Cruz" /></Field>
      <Field label="Monedas de la tarjeta"><Select value={mode} disabled={paired} onChange={e => { setMode(e.target.value as Currency | 'both'); setLink('') }}>
        {(!existing || existing.currency === 'DOP') && <option value="DOP">Pesos (DOP)</option>}
        {(!existing || existing.currency === 'USD') && <option value="USD">Dólares (USD)</option>}
        <option value="both">Pesos y dólares</option>
      </Select></Field>
      {!existing && <Field label="Fecha de apertura"><DateInput name="opened" /></Field>}
      <Field label="Día de corte"><Numeric name="cut" min={1} max={31} value={existing?.cut} step="1" required /></Field>
      <Field label="Día límite de pago"><Numeric name="due" min={1} max={31} value={existing?.due} step="1" required /></Field>
      {!!candidates.length && <Field label="Vincular registro existente" wide><Select value={link} onChange={e => setLink(e.target.value)}>
        <option value="">Crear saldo en la otra moneda</option>
        {candidates.map(card => <option key={card.id} value={card.id}>{[card.name, card.institution, card.currency].filter(Boolean).join(' · ')}</option>)}
      </Select></Field>}
      {linked && <p className="form-tip wide">Se conservarán los movimientos de ambos registros. La tarjeta usará el nombre, la institución y los días de corte y pago de este formulario.</p>}
      {currencies.map(currency => {
        const account = accountIn(currency)
        const opening = openingFor(state.journal, account?.id)
        return <fieldset className="card-form-balance wide" key={`${currency}:${account?.id ?? 'new'}`}>
          <legend>{currency === 'DOP' ? 'Pesos (DOP)' : 'Dólares (USD)'}</legend>
          {existing && !account && <Field label={`Fecha de apertura (${currency})`} wide><DateInput name={`opened-${currency}`} /></Field>}
          <Field label={`Balance utilizado inicial (${currency})`}><Numeric name={`opening-${currency}`} value={Math.abs(opening?.amount ?? 0) / 100} required /></Field>
          <Field label={`Límite de crédito (${currency})`}><Numeric name={`limit-${currency}`} min={0.01} value={account?.limit === undefined ? undefined : account.limit / 100} required /></Field>
          <Field label={`Pendiente al corte (${currency})`} wide><Numeric name={`statement-${currency}`}
            value={account ? pendingAtCut(state, account, today()) / 100 : undefined} placeholder="Cálculo automático" /></Field>
        </fieldset>
      })}
      <p className="form-tip wide">Puedes indicar lo que queda por pagar del último estado de cuenta. Si dejas el campo vacío, Pulso lo calcula con los movimientos registrados.</p>
      <FormActions error={error} busy={busy} onClose={onClose} onDelete={existing ? () => onDelete({ type: 'account', account: existing }) : undefined} />
    </form>
  </Dialog>
}

export function PensionAccountForm({ state, existing, commit, onClose, onDelete }: { state: Finance; existing?: Account; commit: Commit; onClose: Close; onDelete: Delete }) {
  const { error, setError, busy, save } = useSave(commit, onClose)
  const previous = addMonths(monthOf(today()), -1)
  const plan = existing?.pension
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = value(data, 'name')
    const openingBalance = amount(data.get('opening'))
    const month = existing ? monthOf(existing.opened) : value(data, 'month')
    const salary = amount(data.get('salary'))
    if (!name || !validPensionMonth(month) || month > previous) return setError('Indica un nombre y un mes cerrado para el saldo inicial.')
    if ([openingBalance, salary].some(number => !Number.isSafeInteger(number) || number < 0)) return setError('Revisa los importes en pesos.')
    const account: Account = {
      id: existing?.id ?? uid(), kind: 'asset', assetClass: 'investment', assetType: pensionAssetType, currency: 'DOP',
      name, institution: value(data, 'institution'), opened: monthEnd(month),
      pension: { openingBalance, salaries: plan?.salaries ?? [{ month: addMonths(month, 1), amount: salary }], statements: plan?.statements ?? [] },
    }
    void save({ ...state, accounts: replace(state.accounts, account, row => row.id === account.id) }, existing ? 'Fondo actualizado.' : 'Fondo registrado.')
  }

  return <Dialog adjustable title={existing ? 'Editar fondo de pensiones' : 'Registrar fondo de pensiones'} onClose={onClose}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Nombre" wide><input name="name" required maxLength={100} defaultValue={existing?.name ?? 'Mi fondo de pensiones'} /></Field>
      <Field label="AFP (opcional)" wide><input name="institution" maxLength={100} defaultValue={existing?.institution} /></Field>
      <Field label="Mes del saldo inicial"><input type="month" name="month" required min="1900-01" max={previous} disabled={!!existing} defaultValue={existing ? monthOf(existing.opened) : previous} /></Field>
      <Field label="Saldo inicial (DOP)"><Numeric name="opening" value={(plan?.openingBalance ?? 0) / 100} required /></Field>
      {!existing && <Field label="Sueldo mensual cotizable (DOP)" wide><Numeric name="salary" required /></Field>}
      <p className="form-tip wide">Usa el saldo de cierre indicado por tu AFP. Los aportes se estiman desde el mes siguiente.</p>
      <FormActions error={error} busy={busy} onClose={onClose} onDelete={existing ? () => onDelete({ type: 'account', account: existing }) : undefined} />
    </form>
  </Dialog>
}

export function PensionAdjustmentForm({ state, account, mode, month: selected, commit, onClose }: {
  state: Finance; account: Account; mode: 'salary' | 'return'; month: string; commit: Commit; onClose: Close
}) {
  const { error, setError, busy, save } = useSave(commit, onClose)
  const openingMonth = monthOf(account.opened)
  const earliest = mode === 'salary' ? addMonths(openingMonth, 1) : '1900-01'
  const now = today()
  const latest = mode === 'return' ? monthOf(now) : '2200-12'
  const [month, setMonth] = useState(selected < earliest ? earliest : selected > latest ? latest : selected)
  const [entryMode, setEntryMode] = useState<'single' | 'multiple'>('single')
  const loaded = account.pension?.statements.find(row => row.month === month)
  const asPesos = (cents?: number) => cents === undefined ? undefined : cents / 100

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    if (!account.pension) return
    const plan = { ...account.pension }
    let message = 'Rendimiento guardado.'
    if (mode === 'salary') {
      const updated = amount(data.get('amount'))
      if (!validPensionMonth(month) || month < earliest || month > latest) return setError('Selecciona un mes válido para este fondo.')
      if (!Number.isSafeInteger(updated) || updated < 0) return setError('Revisa el importe en pesos.')
      plan.salaries = replace(plan.salaries, { month, amount: updated }, row => row.month === month)
      message = 'Sueldo actualizado desde el mes seleccionado.'
    } else {
      try {
        if (entryMode === 'multiple') {
          const entries = parsePensionStatements(value(data, 'statementRows'), now, openingMonth)
          for (const entry of entries) {
            const previous = plan.statements.find(row => row.month === entry.month)
            plan.statements = replace(plan.statements, { ...previous, ...entry }, row => row.month === entry.month)
          }
          message = `Estado de cuenta guardado · ${entries.length} ${entries.length === 1 ? 'mes' : 'meses'}.`
        } else {
          const values = ['netReturn', 'mandatory', 'voluntary', 'withdrawals', 'balance'].map(key => value(data, key))
          const statement = pensionStatement(month, values, now, openingMonth)
          plan.statements = replace(plan.statements, statement, row => row.month === month)
        }
      } catch (error) {
        return setError(error instanceof Error ? error.message : 'Revisa el estado de cuenta.')
      }
    }
    const updated = { ...account, pension: plan }
    const projection = pensionSchedule(updated, monthEnd(monthOf(now)))
    if (projection.rows.some(row => row.balance < 0 || !Number.isSafeInteger(row.balance))) {
      return setError('Revisa los movimientos y el saldo. El fondo no puede tener un saldo negativo.')
    }
    void save({ ...state, accounts: replace(state.accounts, updated, row => row.id === account.id) }, message)
  }

  return <Dialog adjustable title={mode === 'salary' ? 'Actualizar sueldo cotizable' : 'Agregar rendimiento'} onClose={onClose}>
    <form className="form-grid" onSubmit={submit}>
      {mode === 'return' && <div className="wide"><Tabs value={entryMode} values={[[ 'single', 'Un mes'], ['multiple', 'Varios meses']]}
        set={next => { setEntryMode(next); setError('') }} /></div>}
      {mode === 'return' && entryMode === 'multiple' ? <>
        <Field label="Meses del estado de cuenta (DOP)" wide><textarea className="statement-rows" name="statementRows" rows={7}
          placeholder={'2026-01; 120.50; 5400.00; 200.00; 0.00; 25720.50'} required /></Field>
        <p className="form-tip wide">Pega una fila por mes. Separa las columnas con punto y coma o tabulaciones. Usa este orden: mes AAAA-MM, rendimiento neto, aporte obligatorio, voluntarios y otros, egresos y saldo AFP.</p>
      </> : <>
        <Field label={mode === 'salary' ? 'Mes de vigencia' : 'Mes del estado de cuenta'} wide>
          <input type="month" required min={earliest} max={latest} value={month} onChange={event => setMonth(event.target.value)} />
        </Field>
        {mode === 'salary' ? <>
          <Field label="Sueldo cotizable (DOP)" wide><Numeric key={month} name="amount" value={pensionSalary(account, month) / 100} required /></Field>
          <p className="form-tip wide">El nuevo sueldo se aplica desde ese mes y conserva los anteriores.</p>
        </> : <div key={month} className="form-grid wide">
          <Field label="Rendimiento neto (DOP)" wide><input name="netReturn" type="number" step="0.01" inputMode="decimal" defaultValue={asPesos(loaded?.netReturn)} /></Field>
          <Field label="Aporte obligatorio (DOP)"><Numeric name="mandatory" value={asPesos(loaded?.mandatory)} /></Field>
          <Field label="Voluntarios y otros (DOP)"><Numeric name="voluntary" value={asPesos(loaded?.voluntary)} /></Field>
          <Field label="Egresos (DOP)"><Numeric name="withdrawals" value={asPesos(loaded?.withdrawals)} /></Field>
          <Field label="Saldo según la AFP (DOP)"><Numeric name="balance" value={asPesos(loaded?.balance)} required={month <= openingMonth} /></Field>
          <p className="form-tip wide">{month <= openingMonth ? 'Incluye el saldo AFP para conservar este mes como un saldo confirmado.'
            : 'Si indicas el saldo de la AFP, Pulso lo usa como saldo de cierre de ese mes.'}</p>
        </div>}
      </>}
      <FormActions error={error} busy={busy} onClose={onClose} />
    </form>
  </Dialog>
}

export function AccountForm({ state, kind, existing, preset, commit, onClose, onDelete }: { state: Finance; kind: Exclude<AccountKind, 'card'>; existing?: Account; preset?: string; commit: Commit; onClose: Close; onDelete: Delete }) {
  const { error, setError, busy, save } = useSave(commit, onClose)
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? (kind === 'stock' || kind === 'crypto' ? 'USD' : 'DOP'))
  const [autoPrice, setAutoPrice] = useState(existing?.marketAuto ?? true)
  const [interestType, setInterestType] = useState(existing?.monthlyInterest !== undefined ? 'fixed' : 'rate')
  const [assetClass, setAssetClass] = useState<AssetClass>(existing?.assetClass ?? (preset === 'Otra inversión' ? 'investment' : 'property'))
  const priorOpening = openingFor(state.journal, existing?.id)
  const priorQuote = existing && quoteFor(state, existing.id)
  const priorPrice = priorQuote?.price ?? existing?.cost
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const opened = existing?.opened ?? value(data, 'opened')
    const id = existing?.id ?? uid()
    const account: Account = { id, kind, currency, opened, name: value(data, 'name'), institution: value(data, 'institution') }
    if (!account.name) return setError('Introduce un nombre.')
    if (kind === 'debt') Object.assign(account, { apr: n(data, 'apr'), term: n(data, 'term'), installment: amount(data.get('installment')) })
    if (kind === 'yield') account.apr = n(data, 'apr')
    if (isSecurity(account)) {
      account.ticker = value(data, 'ticker').toUpperCase()
      account.cost = optional(data, 'cost') ? n(data, 'cost') : undefined
      account.costEstimated = account.cost !== undefined && data.get('costEstimated') === 'on'
      account.quantity = n(data, 'quantity')
      account.marketAuto = currency === 'USD' && autoPrice
    }
    if (kind === 'loan') Object.assign(account, { due: n(data, 'due'), ...(interestType === 'fixed'
      ? { monthlyInterest: amount(data.get('monthlyInterest')) } : { monthlyRate: n(data, 'monthlyRate') }) })
    if (isSecurity(account) && !account.ticker) return setError('Introduce el ticker o símbolo del activo.')
    if (kind === 'asset') {
      account.assetClass = assetClass
      account.assetType = value(data, 'assetType')
      account.cost = optional(data, 'cost') ? n(data, 'cost') : undefined
      if (!account.assetType) return setError('Introduce el tipo de activo.')
    }
    const next = { ...state, accounts: replace(state.accounts, account, row => row.id === id) }
    const opening = amount(data.get('opening'))
    if (!Number.isSafeInteger(opening)) return setError('El saldo inicial excede la precisión permitida.')
    if (!isValuedAsset(account)) {
      next.journal = withOpening(state, account, opening, priorOpening)
      const balanceError = validateBalances(next)
      if (balanceError) return setError(balanceError)
    } else {
      if (optional(data, 'price')) {
        const price = n(data, 'price')
        const quote = { account: id, date: today(), price }
        if (price !== priorPrice || !priorQuote) next.quotes = replace(state.quotes, quote, row => row.account === id && row.date === quote.date)
      }
      if (!Number.isSafeInteger(positionValue(next, account)) || !Number.isSafeInteger(positionCost(account))) return setError('El valor del activo excede la precisión permitida.')
    }
    void save(next, existing ? 'Registro actualizado.' : 'Registro creado.')
  }
  return <Dialog adjustable onClose={onClose} title={`${existing ? 'Editar' : 'Registrar'} · ${accountLabels[kind]}`}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Nombre" wide><input name="name" required maxLength={100} defaultValue={existing?.name} /></Field>
      <Field label={kind === 'loan' || kind === 'asset' ? 'Referencia (opcional)' : 'Institución (opcional)'} wide><input name="institution" maxLength={100} defaultValue={existing?.institution} /></Field>
      <Field label="Moneda"><Select disabled={!!existing} value={currency} onChange={e => setCurrency(e.target.value as Currency)}><option>DOP</option><option>USD</option></Select></Field>
      {!existing && <Field label={kind === 'debt' || kind === 'asset' ? 'Fecha de adquisición' : 'Fecha de apertura'}><DateInput name="opened" /></Field>}
      {kind !== 'stock' && kind !== 'crypto' && kind !== 'asset' && <Field label={kind === 'debt' ? 'Monto original' : kind === 'loan' ? 'Capital ya prestado al abrir' : 'Balance inicial'}>
        <Numeric name="opening" min={kind === 'debt' ? 0.01 : 0} value={priorOpening ? Math.abs(priorOpening.amount) / 100 : kind === 'debt' ? undefined : 0} required />
      </Field>}
      {(kind === 'debt' || kind === 'yield') && <Field label="Tasa anual (%)"><Numeric name="apr" max={1000} value={existing?.apr} required /></Field>}
      {kind === 'debt' && <>
        <Field label="Plazo original (meses)"><Numeric name="term" min={1} max={600} step="1" value={existing?.term} required /></Field>
        <Field label="Cuota mensual"><Numeric name="installment" min={0.01} value={existing?.installment === undefined ? undefined : existing.installment / 100} required /></Field>
      </>}
      {(kind === 'stock' || kind === 'crypto') && <>
        <Field label="Ticker o símbolo"><input name="ticker" required maxLength={16} defaultValue={existing?.ticker} /></Field>
        <Field label="Cantidad"><Numeric name="quantity" min={0.00000001} step="any" value={existing?.quantity} required /></Field>
        <Field label="Costo promedio por unidad (opcional)"><Numeric name="cost" step="any" value={existing?.cost} /></Field>
        <Field label={currency === 'USD' && autoPrice ? 'Precio manual de respaldo (opcional)' : 'Precio de mercado por unidad'}><Numeric name="price" step="any" value={priorPrice} required={currency !== 'USD' || !autoPrice} /></Field>
        <label className="check-row wide"><input name="costEstimated" type="checkbox" defaultChecked={existing?.costEstimated} />Costo promedio estimado</label>
        {currency === 'USD' && <label className="check-row wide"><input type="checkbox" checked={autoPrice} onChange={event => setAutoPrice(event.target.checked)} />Actualizar precio desde la web</label>}
      </>}
      {kind === 'asset' && <>
        <Field label="Clasificación"><Select value={assetClass} onChange={e => setAssetClass(e.target.value as AssetClass)}><option value="investment">Otra inversión</option><option value="property">Bien patrimonial</option></Select></Field>
        <Field label="Tipo de activo"><input name="assetType" required maxLength={80} defaultValue={existing?.assetType ?? (preset === 'Vehículo' || preset === 'Vivienda' ? preset : '')} placeholder={assetClass === 'investment' ? 'Ej. Bono o fondo' : 'Ej. Vehículo o vivienda'} /></Field>
        <Field label="Costo de adquisición (opcional)"><Numeric name="cost" value={existing?.cost} /></Field>
        <Field label="Valor actual"><Numeric name="price" value={priorPrice} required /></Field>
      </>}
      {kind === 'loan' && <>
        <Field label="Día de cobro"><Numeric name="due" min={1} max={31} step="1" value={existing?.due} required /></Field>
        <Field label="Cálculo de interés mensual"><Select value={interestType} onChange={e => setInterestType(e.target.value)}><option value="rate">Tasa sobre el capital vigente</option><option value="fixed">Monto mensual fijo</option></Select></Field>
        {interestType === 'rate' ? <Field label="Tasa mensual (%)"><Numeric name="monthlyRate" max={100} value={existing?.monthlyRate} required /></Field>
          : <Field label="Interés mensual"><Numeric name="monthlyInterest" value={existing?.monthlyInterest === undefined ? undefined : existing.monthlyInterest / 100} required /></Field>}
      </>}
      <FormActions error={error} busy={busy} onClose={onClose} onDelete={existing ? () => onDelete({ type: 'account', account: existing }) : undefined} />
    </form>
  </Dialog>
}

export function RuleForm({ state, month, existing, showInCalendar = false, commit, onClose, onDelete }: {
  state: Finance; month: string; existing?: Rule; showInCalendar?: boolean; commit: Commit; onClose: Close; onDelete: Delete
}) {
  const [kind, setKind] = useState<RuleKind>(existing?.kind ?? 'expense')
  const [calendar, setCalendar] = useState(existing ? Boolean(existing.calendar) : showInCalendar)
  const [source, setSource] = useState(existing?.from ?? '')
  const from = accountFor(state, source)
  const [destination, setDestination] = useState(existing?.to ?? '')
  const { error, setError, busy, save } = useSave(commit, onClose)
  const categories = categoryChoices(state, kind, existing?.category)
  const hasCategory = categoryType(kind) !== undefined
  const current = monthOf(today())
  const latestOccurrence = state.occurrences.filter(o => o.rule === existing?.id).map(o => o.month).sort().at(-1)
  const firstEditMonth = addMonths(latestOccurrence && latestOccurrence > current ? latestOccurrence : current, 1)
  const defaultStart = existing ? firstEditMonth : month
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const start = value(form, 'start')
    const end = optional(form, 'end')
    const category = hasCategory ? optional(form, 'category') : undefined
    const row: Rule = { id: uid(), name: value(form, 'name') || defaultConcept(kind, categories, category),
      kind, from: kind !== 'income' ? source || undefined : undefined, to: kind !== 'expense' ? destination || undefined : undefined, category,
      start, end, day: calendar ? n(form, 'day') : existing?.day ?? 1, calendar, amount: amount(form.get('amount')) }
    if (!Number.isSafeInteger(row.amount)) return setError('Revisa el importe.')
    if (end && end < start) return setError('El último mes debe ser igual o posterior al primero.')
    const firstDate = calendar ? inMonth(start, row.day) : monthEnd(start)
    if ([row.from, row.to].some(id => id && (accountFor(state, id)?.opened ?? '') > firstDate)) return setError('La primera partida debe ocurrir después de la apertura de las cuentas.')
    const rules = existing ? state.rules.flatMap(r => r.id !== existing.id ? [r]
      : r.start < start ? [{ ...r, end: addMonths(start, -1) }] : state.occurrences.some(o => o.rule === r.id) ? [r] : []) : state.rules
    if (existing && rules.some(r => r.id === existing.id && !r.end)) return setError('Elige un primer mes posterior a las partidas ya guardadas.')
    void save({ ...state, rules: [...rules, row] }, 'Partida fija guardada.')
  }
  return <Dialog adjustable onClose={onClose} title={existing ? 'Editar regla para meses futuros' : 'Nueva partida fija'}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Concepto (opcional)" wide><input name="name" maxLength={100} defaultValue={existing?.name} /></Field>
      <Field label="Tipo"><Select value={kind} onChange={e => { setKind(e.target.value as RuleKind); setSource(''); setDestination('') }}>
        {entering.filter(k => k !== 'loan_receipt' && k !== 'loan_issue').map(k => <option key={k} value={k}>{movementLabels[k]}</option>)}
      </Select></Field>
      <Field label={`Importe mensual (${budgetCurrency(state, { kind, from: source, to: destination } as Rule)})`}><Numeric name="amount" min={0.01} value={existing ? existing.amount / 100 : undefined} required /></Field>
      {kind !== 'income' && <Field label="Cuenta de origen"><Select value={source} required onChange={e => setSource(e.target.value)}><AccountOptions accounts={sources(state, kind)} /></Select></Field>}
      {kind !== 'expense' && <Field label="Cuenta de destino"><Select value={destination} required onChange={e => setDestination(e.target.value)}><AccountOptions accounts={destinations(state, kind, from)} /></Select></Field>}
      {hasCategory && <Field label="Categoría"><Select key={kind} name="category" required={kind !== 'transfer'} defaultValue={existing?.category ?? (kind === 'debt_payment' ? ids.loanPayment : '')}><CategoryOptions categories={categories} optional={kind === 'transfer'} /></Select></Field>}
      <label className="check-row wide"><input type="checkbox" checked={calendar} onChange={event => setCalendar(event.target.checked)} />Mostrar en el calendario</label>
      {calendar && <Field label="Día del mes"><Numeric name="day" min={1} max={31} step="1" value={existing?.day} required /></Field>}
      <Field label="Primer mes"><input type="month" name="start" required defaultValue={defaultStart} min={existing ? firstEditMonth : '1900-01'} max="2200-12" /></Field>
      <Field label="Último mes (opcional)"><input type="month" name="end" defaultValue={existing?.end} min="1900-01" max="2200-12" /></Field>
      <FormActions error={error} busy={busy} onClose={onClose} deleteLabel="Eliminar regla mensual"
        onDelete={existing ? () => onDelete({ type: 'rule', rule: existing }) : undefined} />
    </form>
  </Dialog>
}

export function OccurrenceForm({ state, rule, month, occurrence, disabled, commit, onClose, onDelete }: {
  state: Finance; rule: Rule; month: string; occurrence?: Occurrence; disabled?: boolean; commit: Commit; onClose: Close; onDelete: Delete
}) {
  const { error, busy, save } = useSave(commit, onClose)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const row: Occurrence = { ...occurrence, rule: rule.id, month, amount: amount(data.get('amount')), skipped: data.get('skip') === 'on' }
    void save({ ...state, occurrences: replace(state.occurrences, row, o => o.rule === row.rule && o.month === row.month) }, 'Proyección actualizada.')
  }
  return <Dialog adjustable onClose={onClose} title="Editar partida del mes"><form className="form-grid" onSubmit={submit}>
    <Field label={`${rule.name} (${budgetCurrency(state, rule)})`} wide><Numeric name="amount" min={0.01} value={(occurrence?.amount ?? rule.amount) / 100} required /></Field>
    {!occurrence?.movement && <label className="check-row wide"><input type="checkbox" name="skip" defaultChecked={disabled ?? occurrence?.skipped} />Omitir solo este mes</label>}
    <FormActions error={error} busy={busy} onClose={onClose} deleteLabel="Eliminar partida del mes"
      onDelete={() => onDelete({ type: 'occurrence', rule, month })} />
  </form></Dialog>
}

export function TargetForm({ state, month, category, currency, kind, commit, onClose, onDelete }: {
  state: Finance; month: string; category?: string; currency: Currency; kind: CategoryKind; commit: Commit; onClose: Close; onDelete: Delete
}) {
  const [selected, setSelected] = useState(category ?? '')
  const { error, setError, busy, save } = useSave(commit, onClose)
  const rate = rateFor(state, monthEnd(month))
  const old = state.targets.find(t => t.category === selected && t.month === month)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const match = (t: Finance['targets'][number]) => t.month === month && t.category === selected
    if (currency === 'USD' && !rate) return setError('Registra una tasa USD/DOP para ese mes.')
    const row = { month, category: selected, amount: convert(amount(data.get('amount')), currency, 'DOP', rate ?? 1) }
    void save({ ...state, targets: replace(state.targets, row, match) }, 'Meta guardada.')
  }
  return <Dialog adjustable onClose={onClose} title={kind === 'expense' ? 'Límite por categoría' : 'Meta de ingresos'}><form className="form-grid" onSubmit={submit}>
    <Field label="Categoría" wide><Select required value={selected} onChange={e => setSelected(e.target.value)}><CategoryOptions categories={state.categories.filter(c => c.kind === kind && (c.active || c.id === category))} /></Select></Field>
    <Field label={`Presupuesto total (${currency})`} wide><Numeric key={selected} name="amount" value={old ? convert(old.amount, 'DOP', currency, rate ?? 1) / 100 : undefined} required /></Field>
    <p className="form-tip wide">Este importe se usa al comparar el presupuesto con tus movimientos del mes.</p>
    <FormActions error={error} busy={busy} onClose={onClose} onDelete={old ? () => onDelete({ type: 'target', target: old }) : undefined} />
  </form></Dialog>
}

export function CategoryForm({ state, existing, commit, onClose, onDelete }: { state: Finance; existing?: Category; commit: Commit; onClose: Close; onDelete: Delete }) {
  const { error, setError, busy, save } = useSave(commit, onClose)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const kind = existing?.kind ?? value(data, 'kind') as Category['kind']
    const name = value(data, 'name')
    if (!categoryNameAvailable(state.categories, kind, name, existing?.id)) return setError('Introduce un nombre de categoría único.')
    const restoreSavings = kind === 'expense' && name.toLocaleLowerCase('es') === 'ahorro' && !state.categories.some(c => c.id === ids.savings)
    const row: Category = { id: existing?.id ?? (restoreSavings ? ids.savings : uid()), name, kind, active: data.get('active') === 'on' }
    void save({ ...state, categories: replace(state.categories, row, c => c.id === row.id) }, 'Categoría guardada.')
  }
  return <Dialog adjustable onClose={onClose} title={existing ? 'Editar categoría' : 'Nueva categoría'}><form className="form-grid" onSubmit={submit}>
    <Field label="Nombre" wide><input name="name" maxLength={100} required defaultValue={existing?.name} /></Field>
    <Field label="Tipo" wide><Select name="kind" disabled={!!existing} defaultValue={existing?.kind}><option value="expense">Gasto</option><option value="income">Ingreso</option></Select></Field>
    <label className="check-row wide"><input type="checkbox" name="active" defaultChecked={existing?.active ?? true} />Categoría activa</label>
    <FormActions error={error} busy={busy} onClose={onClose} onDelete={existing ? () => onDelete({ type: 'category', category: existing }) : undefined} />
  </form></Dialog>
}

export function PriceForm({ state, account, commit, onClose, onDelete }: { state: Finance; account?: Account; commit: Commit; onClose: Close; onDelete: Delete }) {
  const { error, setError, busy, save } = useSave(commit, onClose)
  const [date, setDate] = useState(today)
  const quotes = account ? state.quotes.filter(quote => quote.account === account.id) : []
  const history = [...(account ? quotes : state.rates)].sort((a, b) => b.date.localeCompare(a.date))
  const active = history.find(item => item.date === date)
  const current = active ? 'price' in active ? active.price : active.rate : undefined
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const price = n(new FormData(event.currentTarget), 'price')
    if (account) {
      const units = account.kind === 'asset' ? 1 : account.quantity ?? 0
      if (!Number.isSafeInteger(Math.round(price * units * 100))) return setError('La valoración excede la precisión permitida.')
      const row = { date, account: account.id, price }
      void save({ ...state, quotes: replace(state.quotes, row, q => q.date === date && q.account === account.id) }, 'Valoración guardada.')
    } else {
      const row = { date, rate: price }
      void save({ ...state, rates: replace(state.rates, row, q => q.date === date) }, 'Tipo de cambio guardado.')
    }
  }
  return <Dialog adjustable onClose={onClose} title={account ? `Valoraciones · ${account.ticker ?? account.name}` : 'Tipo de cambio USD/DOP'}>
    <form className="form-grid" onSubmit={submit}>
      <Field label="Fecha"><input required type="date" min={account?.opened} max={today()} value={date} onChange={e => setDate(e.target.value)} /></Field>
      <Field label={account ? account.kind === 'asset' ? `Valor (${account.currency})` : `Precio unitario (${account.currency})` : 'Pesos dominicanos por US$ 1'}>
        <Numeric key={date} name="price" value={current} min={account ? 0 : 0.000001} max={account ? Number.MAX_SAFE_INTEGER / 100 : 100000} step="any" required />
      </Field>
      <FormActions error={error} busy={busy} onClose={onClose} />
    </form>
    {history.length > 0 && <section className="record-history"><h3>Historial</h3>{history.map(item => <div className="rule-row" key={item.date}>
      <div><strong>{item.date}</strong><small>{'price' in item ? money(item.price * 100, account?.currency, 2) : numberText(item.rate, 6)}</small></div>
      <div className="row-actions">
        <button className="icon-button" type="button" aria-label={`Editar ${item.date}`} onClick={() => setDate(item.date)}><Edit3 size={16} /></button>
        <button className="icon-button danger-icon" type="button" aria-label={`Eliminar ${item.date}`}
          onClick={() => onDelete('price' in item ? { type: 'quote', quote: item } : { type: 'rate', rate: item })}><Trash2 size={16} /></button>
      </div>
    </div>)}</section>}
  </Dialog>
}

export function MovementDetail({ state, movement, onClose, onEdit, onDelete }: { state: Finance; movement: Movement; onClose: Close; onEdit: Close; onDelete: Delete }) {
  const from = accountFor(state, movement.from)
  const to = accountFor(state, movement.to)
  const native = (movement.kind === 'loan_receipt' ? to : from ?? to)?.currency ?? 'DOP'
  const category = state.categories.find(c => c.id === movement.category)
  const tax = state.journal.find(row => row.transactionTax?.movement === movement.id)
  const taxParent = movement.transactionTax && state.journal.find(row => row.id === movement.transactionTax?.movement)
  return <Dialog title={movement.name} onClose={onClose}><div className="movement-detail">
    <p>{movementLabels[movement.kind]} · {movement.date}</p><strong>{money(movement.amount, native, 2)}</strong>
    <dl className="detail-grid">{from && <div><dt>Origen</dt><dd>{from.name}</dd></div>}{to && <div><dt>Destino</dt><dd>{to.name}</dd></div>}
      {category && <div><dt>Categoría</dt><dd>{category.name}</dd></div>}
      {movement.received && to && <div><dt>Importe recibido</dt><dd>{money(movement.received, to.currency, 2)}</dd></div>}
      {tax && <><div><dt>Impuesto registrado</dt><dd>{money(tax.amount, native, 2)}</dd></div>
        <div><dt>Total debitado</dt><dd>{money(movement.amount + tax.amount, native, 2)}</dd></div></>}
      {taxParent && <div><dt>Movimiento vinculado</dt><dd>{taxParent.name}</dd></div>}
      {groupedPayment(movement.kind) && <><div><dt>Capital</dt><dd>{money(movement.principal ?? 0, native, 2)}</dd></div><div><dt>Interés</dt><dd>{money(movement.interest ?? 0, native, 2)}</dd></div>
        {movement.kind === 'debt_payment' && <div><dt>Otros cargos</dt><dd>{money(movement.fees ?? 0, native, 2)}</dd></div>}</>}
    </dl>
    {movement.fx && (from?.currency === 'USD' || to?.currency === 'USD') && <p className="form-tip"><ArrowRightLeft size={14} /> Tasa registrada {numberText(movement.fx, 6)} RD$ por US$ 1</p>}
    <div className="form-actions movement-actions">
      {movement.kind !== 'opening' && <button type="button" className="button danger delete-action" onClick={() => onDelete({ type: 'movement', movement })}><Trash2 size={15} />Eliminar</button>}
      <button type="button" className="button secondary" onClick={onEdit}><Edit3 size={15} />{movement.kind === 'opening' ? 'Editar saldo inicial' : taxParent ? 'Editar movimiento vinculado' : 'Editar movimiento'}</button>
    </div>
  </div></Dialog>
}

export function DeleteDialog({ state, target, commit, onClose }: { state: Finance; target: DeleteTarget; commit: Commit; onClose: Close }) {
  const { error, busy, save } = useSave(commit, onClose)
  const [confirmed, setConfirmed] = useState(false)
  const removal = removeRecord(state, target)
  const blocked = removal.blocked || (target.type === 'movement' || target.type === 'account' ? validateBalances(removal.next) : '')
  const linked = !!removal.movements
  const monthly = target.type === 'occurrence'
  return <Dialog title={`Eliminar · ${removal.name}`} onClose={onClose}>
    <div className="help-content">
      <p>{blocked || removal.impact}</p>
      {!blocked && <p className="form-tip">Esta acción es permanente.</p>}
      {!blocked && linked && <label className="check-row"><input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />Confirmo la eliminación de los movimientos vinculados.</label>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="button secondary" onClick={onClose}>{blocked ? 'Cerrar' : 'Cancelar'}</button>
        {!blocked && <button type="button" className="button danger" disabled={busy || (linked && !confirmed)}
          onClick={() => void save(removal.next, monthly ? 'Partida eliminada del mes.' : 'Registro eliminado.')}>
          <Trash2 size={15} />{busy ? 'Eliminando…' : monthly ? 'Eliminar partida del mes' : 'Eliminar definitivamente'}
        </button>}
      </div>
    </div>
  </Dialog>
}

export type { MoveConfig }
