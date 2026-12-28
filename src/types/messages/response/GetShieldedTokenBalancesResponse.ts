import { ShieldedTokenBalance, ShieldedTokenSnapshot } from '../../ShieldedTokens'

export interface GetShieldedTokenBalancesResponse {
  // One entry per token asked for, in the order they were asked, including the
  // ones that hold nothing - a caller showing a list wants the zeroes too.
  balances: ShieldedTokenBalance[]
  // Included when adding tokens or refreshing the saved list.
  snapshots?: ShieldedTokenSnapshot[]
}
