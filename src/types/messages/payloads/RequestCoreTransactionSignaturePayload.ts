export interface RequestCoreTransactionSignaturePayload {
  // The unsigned transaction, hex. Its inputs must be unspent outputs of this
  // wallet: there is no key for anything else.
  hex: string
  attemptId?: string
  poll?: boolean
}
