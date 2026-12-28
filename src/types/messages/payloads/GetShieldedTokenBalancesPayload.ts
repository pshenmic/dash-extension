import type { ScopedPayload } from '../../../utils/validateRepositoryScopePayload'

// An optional scope rejects a check after the selected wallet or network changes.
export interface GetShieldedTokenBalancesPayload extends ScopedPayload {
  // Checking the network for new notes requires the wallet's viewing key.
  password: string
  // Omit to refresh the wallet's saved tokens.
  tokenIds?: string[]
  // Add these custom tokens to the wallet, even at a zero balance.
  remember?: boolean
  account?: number
}
