export interface ApproveCoreTransactionSignaturePayload {
  id: string
  // The input keys come out of the seed, so signing needs the password.
  password: string
}
