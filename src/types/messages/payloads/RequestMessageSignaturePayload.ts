export interface RequestMessageSignaturePayload {
  message: string
  // Core address of this wallet to sign with. Must be one the wallet derives,
  // which is checked when the user approves.
  address: string
}
