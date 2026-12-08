// What `requestTransfer` resolves with: the payment and the Core transaction
// that made it, and nothing about where the money came from.
export interface TransferResult {
  // The extension's id for this payment request. Every call is a payment of its
  // own, so two requests for the same address and amount have different ids.
  id: string
  // The recipient, and what it receives, in duffs. Fees are paid by the sender
  // on top of this amount.
  address: string
  amountDuffs: string
  // The Core transaction that pays the recipient, already on the network.
  txid: string
}
