export interface ApproveMessageSignaturePayload {
  id: string
  // The address key comes out of the seed, so signing needs the password.
  password: string
}
