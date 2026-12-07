import { PaymentRequest } from '../../PaymentRequest'

export interface GetPaymentRequestResponse {
  request: PaymentRequest
  // True when the wallet or network the request was made against is no longer
  // the current one: it can no longer be confirmed.
  contextChanged: boolean
}
