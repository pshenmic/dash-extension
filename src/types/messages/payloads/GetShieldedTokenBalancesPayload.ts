export interface GetShieldedTokenBalancesPayload {
  // Notes are trial-decrypted with the wallet's viewing key, so reading any
  // shielded balance needs the password.
  password: string
  // Tokens to read. Omitted means the ones this wallet has used, which is what
  // it can offer without being told where to look.
  tokenIds?: string[]
  // Keep the named tokens in the wallet's list, so they come back without
  // `tokenIds` next time, even at a zero balance. For a token the user looked
  // up by hand.
  remember?: boolean
  account?: number
}
