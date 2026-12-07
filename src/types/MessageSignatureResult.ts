export interface MessageSignatureResult {
  // base64 of the compact signature, in the Dash standard message format:
  // what `signmessage` produces, and what `verifymessage` checks.
  signature: string
  // The address it was made with.
  address: string
}
