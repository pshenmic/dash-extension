export interface RequestSendPaymentPayload {
  // A Core, Platform or Orchard address of the wallet's current network.
  address: string
  // What the recipient receives, in duffs; bigint does not cross the messaging
  // boundary. Fees are paid on top of it.
  amountDuffs: string
  // A Core address of this wallet to spend from, when the website was granted
  // one and wants the payment to come out of it. Left out, the wallet picks
  // inputs across the whole account.
  fromAddress?: string
}
