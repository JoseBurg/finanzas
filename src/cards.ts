import type { Account } from './model.ts'

export function cardCredit(card: Account, balance: number) {
  const limit = card.limit ?? 0
  const used = Math.max(0, -balance)
  return { limit, used, available: limit - used }
}

export function cardAccounts(accounts: Account[], card: Account) {
  return card.kind === 'card' && card.cardGroup
    ? accounts.filter(account => account.kind === 'card' && account.cardGroup === card.cardGroup)
      .sort((a, b) => a.currency.localeCompare(b.currency))
    : [card]
}

export function creditCards(accounts: Account[]) {
  const cards = new Map<string, Account[]>()
  for (const account of accounts) {
    if (account.kind !== 'card') continue
    const id = account.cardGroup ? `group:${account.cardGroup}` : `account:${account.id}`
    const balances = cards.get(id)
    if (balances) balances.push(account)
    else cards.set(id, [account])
  }
  return [...cards.values()].map(balances => balances.sort((a, b) => a.currency.localeCompare(b.currency)))
}
