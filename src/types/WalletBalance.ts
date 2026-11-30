export interface WalletBalance {
  // Duffs, as a string: bigint does not cross the messaging boundary.
  balance: string
  network: string
}
