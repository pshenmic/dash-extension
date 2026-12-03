export interface ApproveAddressRequestPayload {
  id: string
  // The addresses the user picked on the screen. Checked against the wallet's
  // own candidates before anything is granted.
  addresses: string[]
}
