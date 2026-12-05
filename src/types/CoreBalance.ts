// The answer to `signer.getCoreBalance`: what the handler returns, what the
// client resolves with, and what the page is handed. One type, because the
// three are the same object - nothing is added or dropped on the way out.
export interface CoreBalance {
  // Duffs of the whole Core account, as a string: bigint does not cross the
  // messaging boundary. The explorer indexes the mempool, so a send made a
  // moment ago is already reflected.
  balance: string
  network: string
}
