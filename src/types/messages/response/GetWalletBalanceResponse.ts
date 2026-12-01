export interface GetWalletBalanceResponse {
  // Duffs of the whole wallet account, as a string: bigint does not cross the
  // messaging boundary. The explorer indexes the mempool, so a send made a
  // moment ago is already reflected.
  balance: string
  network: string
}
