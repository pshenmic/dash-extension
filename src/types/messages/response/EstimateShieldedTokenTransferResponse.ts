export interface EstimateShieldedTokenTransferResponse {
  tokenId: string
  // Credits the signing identity pays. Estimated from the note count: the
  // Orchard bundle plus the transition's own weight.
  feeCredits: string
  // Notes the spend would select for the amount asked about, or for the
  // largest one when no amount was named.
  notesCount: number
  // The largest amount one transfer can move, in token units. The whole
  // shielded balance is spendable - the fee is paid in credits, not in tokens -
  // up to the note cap one transaction may spend.
  maxAmount: string
  // Everything the wallet holds in this pool, spendable in one transfer or not.
  balance: string
}
