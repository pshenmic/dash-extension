export interface EstimateShieldedTokenTransferPayload {
  tokenId: string
  password: string
  // Token units. Omitted asks what the largest single transfer would be.
  amount?: string
  account?: number
  // Narrows the spend to notes on these shielded addresses.
  fromAddresses?: string[]
}
