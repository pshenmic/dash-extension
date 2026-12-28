import type { RepositoryScope, TokenData } from '../types'

// Number of distinct tokens with a positive balance across several token lists.
export const countHeldTokens = (tokenLists: TokenData[][]): number => {
  const held = new Set<string>()

  for (const token of tokenLists.flat()) {
    if (token.balance != null && BigInt(token.balance) > 0n) {
      held.add(token.identifier)
    }
  }

  return held.size
}

export const getShieldedTokenStorageKeys = ({ network, walletId }: RepositoryScope): { ids: string, balances: string } => ({
  ids: `shieldedTokens_${network}_${walletId}`,
  balances: `shieldedTokenBalances_${network}_${walletId}`
})

export const validateShieldedTokenAccount = (account?: number): string | null => {
  if (account != null && (!Number.isSafeInteger(account) || account < 0)) {
    return 'Account must be a non-negative integer'
  }

  return null
}
