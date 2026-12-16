export type Currency = 'DOP' | 'USD'
export type AccountKind = 'bank' | 'card' | 'debt' | 'stock' | 'crypto' | 'yield' | 'loan' | 'asset'
export type AssetClass = 'investment' | 'property'
export type CategoryKind = 'income' | 'expense'
export type MovementKind = CategoryKind | 'opening' | 'transfer' | 'card_payment' | 'debt_payment' | 'loan_issue' | 'loan_receipt'
export type RuleKind = CategoryKind | 'transfer' | 'debt_payment' | 'card_payment'

export const pensionAssetType = 'Fondo de pensiones (AFP)'

export interface PensionStatement {
  month: string
  date: string
  balance?: number
  netReturn?: number
  mandatory?: number
  voluntary?: number
  withdrawals?: number
}

export interface PensionPlan {
  openingBalance: number
  salaries: Array<{ month: string; amount: number }>
  statements: PensionStatement[]
}

export interface Account {
  id: string
  name: string
  kind: AccountKind
  currency: Currency
  opened: string
  institution: string
  cardGroup?: string
  limit?: number
  cut?: number
  due?: number
  cardStatement?: { date: string; amount: number; paid: number }
  apr?: number
  term?: number
  installment?: number
  ticker?: string
  marketAuto?: boolean
  quantity?: number
  cost?: number
  costEstimated?: boolean
  monthlyRate?: number
  monthlyInterest?: number
  assetClass?: AssetClass
  assetType?: string
  pension?: PensionPlan
}

export interface Category {
  id: string
  name: string
  kind: CategoryKind
  active: boolean
}

export interface Movement {
  id: string
  date: string
  kind: MovementKind
  name: string
  from?: string
  to?: string
  category?: string
  amount: number
  received?: number
  principal?: number
  interest?: number
  fees?: number
  fx?: number
  transactionTax?: { movement: string; rate: number; manual?: boolean }
}

export interface Rule {
  id: string
  name: string
  kind: RuleKind
  amount: number
  day: number
  calendar?: boolean
  start: string
  end?: string
  from?: string
  to?: string
  category?: string
}

export interface Occurrence {
  rule: string
  month: string
  amount: number
  movement?: string
  skipped?: boolean
  removed?: boolean
}

export interface Target {
  month: string
  category: string
  amount: number
}

export type MarketSource = 'Yahoo Finance' | 'Coinbase'

export interface Quote {
  account: string
  date: string
  price: number
  market?: { source: MarketSource; observedAt: string }
}

export interface Rate {
  date: string
  rate: number
}

export interface Finance {
  accounts: Account[]
  categories: Category[]
  journal: Movement[]
  rules: Rule[]
  occurrences: Occurrence[]
  targets: Target[]
  quotes: Quote[]
  rates: Rate[]
}

export const accountLabels: Record<AccountKind, string> = {
  bank: 'Cuenta de ahorro', card: 'Tarjeta de crédito', debt: 'Deuda',
  stock: 'Acciones y ETFs', crypto: 'Criptomoneda', yield: 'Ahorro de alto rendimiento', loan: 'Préstamo a terceros', asset: 'Otro activo',
}

export const movementLabels: Record<MovementKind, string> = {
  opening: 'Saldo inicial', income: 'Ingreso', expense: 'Gasto', transfer: 'Transferencia',
  card_payment: 'Pago de tarjeta', debt_payment: 'Cuota de deuda',
  loan_issue: 'Desembolso a terceros', loan_receipt: 'Cobro a terceros',
}

// Keep the reserved indexes so existing category IDs retain their meaning.
const expenses = [
  'Ahorro', 'Vivienda (alquiler / préstamo hipotecario)', 'Mant. de vehículo y/o casa',
  'Transporte o combustible', 'Pago de préstamo', null,
  'Servicio telecomunicación móvil', 'Servicio de Streaming', 'Supermercado', 'Electricidad',
  'Agua', 'Gimnasio/Deporte', null, 'Educación (Universidad/ Colegio)',
  'Gastos médicos', 'Resto - Salidas', 'Barbería',
]
const incomes = [
  'Sueldo', null, 'Remesas', 'Bonos', 'Doble sueldo Navidad', 'Alquileres',
  'Alquiler - parqueo', null, null, 'Ventas', 'Regalo recibido',
  'Interés de ahorros', 'Interés de préstamos',
]
export const ids = {
  savings: 'expense-0', loanPayment: 'expense-4', salary: 'income-0', yieldInterest: 'income-11', loanInterest: 'income-12',
}

export const emptyFinance = (): Finance => ({
  accounts: [], journal: [], rules: [], targets: [], occurrences: [], quotes: [], rates: [],
  categories: [
    ...expenses.flatMap((name, i): Category[] => name ? [{ id: `expense-${i}`, name, kind: 'expense', active: true }] : []),
    ...incomes.flatMap((name, i): Category[] => name ? [{ id: `income-${i}`, name, kind: 'income', active: true }] : []),
  ],
})
