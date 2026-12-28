import { ShieldedTokenSnapshot } from '../../ShieldedTokens'

export interface GetShieldedTokenSyncStateResponse {
  // An ID may predate the first balance check for this account.
  tokenIds: string[]
  snapshots: ShieldedTokenSnapshot[]
}
