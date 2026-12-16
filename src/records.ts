import type { Account, Category, Finance, Movement, Quote, Rate, Rule, Target } from './model.ts'
import { cardAccounts } from './cards.ts'
import { monthLabel } from './finance.ts'

export type DeleteTarget =
  | { type: 'account'; account: Account }
  | { type: 'movement'; movement: Movement }
  | { type: 'rule'; rule: Rule }
  | { type: 'occurrence'; rule: Rule; month: string }
  | { type: 'category'; category: Category }
  | { type: 'target'; target: Target }
  | { type: 'quote'; quote: Quote }
  | { type: 'rate'; rate: Rate }

function includeTransactionTaxes(journal: Movement[], movementIds: Set<string>) {
  for (const movement of journal) {
    if (movement.transactionTax && movementIds.has(movement.transactionTax.movement)) movementIds.add(movement.id)
  }
  return movementIds
}

function removeLinks(state: Finance, movementIds: Set<string>, ruleIds = new Set<string>()) {
  return {
    journal: state.journal.filter(movement => !movementIds.has(movement.id)),
    rules: state.rules.filter(rule => !ruleIds.has(rule.id)),
    occurrences: state.occurrences.filter(item => !ruleIds.has(item.rule))
      .map(item => item.movement && movementIds.has(item.movement) ? { ...item, movement: undefined } : item),
  }
}

export function removeRecord(state: Finance, target: DeleteTarget): { next: Finance; name: string; impact: string; movements?: number; blocked?: string } {
  switch (target.type) {
    case 'account': {
      const { account } = target
      const accounts = cardAccounts(state.accounts, account)
      const ids = new Set(accounts.map(row => row.id))
      const usesAccount = (item: { from?: string; to?: string }) => ids.has(item.from ?? '') || ids.has(item.to ?? '')
      const movementIds = includeTransactionTaxes(state.journal, new Set(state.journal.filter(usesAccount).map(item => item.id)))
      const ruleIds = new Set(state.rules.filter(usesAccount).map(item => item.id))
      const prices = state.quotes.filter(quote => quote.account === account.id).length
      const parts = [
        movementIds.size ? `${movementIds.size} movimientos` : '',
        ruleIds.size ? `${ruleIds.size} reglas de presupuesto` : '',
        prices ? `${prices} valoraciones` : '',
      ].filter(Boolean)
      return {
        name: accounts.length > 1 ? `${account.name} (${accounts.map(row => row.currency).join(' y ')})` : account.name,
        impact: parts.length ? `Se eliminarán los registros vinculados (${parts.join(', ')}). Se recalcularán los saldos y los resultados, incluso en otras cuentas afectadas.` : 'El activo o la cuenta se quitará de tus registros.',
        movements: movementIds.size,
        next: {
          ...state, ...removeLinks(state, movementIds, ruleIds),
          accounts: state.accounts.filter(item => !ids.has(item.id)),
          quotes: state.quotes.filter(quote => !ids.has(quote.account)),
        },
      }
    }
    case 'movement': {
      const { movement } = target
      const paired = state.occurrences.some(item => item.movement === movement.id)
      const movementIds = includeTransactionTaxes(state.journal, new Set([movement.id]))
      return {
        name: movement.name,
        impact: [
          paired ? 'Se recalcularán los saldos y la partida fija volverá a estar pendiente.' : 'Se recalcularán los saldos y los resultados del período.',
          movementIds.size > 1 ? 'También se eliminará el impuesto vinculado.' : '',
        ].filter(Boolean).join(' '),
        next: { ...state, ...removeLinks(state, movementIds) },
      }
    }
    case 'rule':
      return {
        name: target.rule.name,
        impact: 'Se eliminarán las proyecciones de esta regla. Los movimientos ya confirmados seguirán en el diario.',
        next: { ...state, ...removeLinks(state, new Set(), new Set([target.rule.id])) },
      }
    case 'occurrence': {
      const { rule, month } = target
      const matches = (row: Finance['occurrences'][number]) => row.rule === rule.id && row.month === month
      const previous = state.occurrences.find(matches)
      const occurrence = { rule: rule.id, month, amount: rule.amount, ...previous, removed: true }
      return {
        name: rule.name,
        impact: `La partida se quitará del presupuesto de ${monthLabel(month)}.`,
        next: { ...state, occurrences: [...state.occurrences.filter(row => !matches(row)), occurrence] },
      }
    }
    case 'category': {
      const { category } = target
      const used = [...state.journal, ...state.rules, ...state.targets].some(item => item.category === category.id)
      return {
        name: category.name,
        impact: 'La categoría se quitará de la lista.',
        blocked: used ? 'La categoría está asociada a movimientos, reglas o metas. Puedes desactivarla desde Editar categoría para conservar esos registros.' : undefined,
        next: { ...state, categories: state.categories.filter(item => item.id !== category.id) },
      }
    }
    case 'target':
      return {
        name: state.categories.find(category => category.id === target.target.category)?.name ?? 'Meta mensual',
        impact: 'Al quitar la meta, el presupuesto de esa categoría volverá a usar la suma de sus partidas fijas.',
        next: { ...state, targets: state.targets.filter(item => item.month !== target.target.month || item.category !== target.target.category) },
      }
    case 'quote':
      return {
        name: `Valoración del ${target.quote.date}`,
        impact: 'Si era la última valoración, se usará la anterior o el costo registrado.',
        next: { ...state, quotes: state.quotes.filter(item => item.date !== target.quote.date || item.account !== target.quote.account) },
      }
    case 'rate':
      return {
        name: `Tipo de cambio del ${target.rate.date}`,
        impact: 'Las vistas consolidadas usarán la tasa anterior disponible para esa fecha. Se conservan las tasas guardadas en los movimientos.',
        next: { ...state, rates: state.rates.filter(item => item.date !== target.rate.date) },
      }
  }
}
