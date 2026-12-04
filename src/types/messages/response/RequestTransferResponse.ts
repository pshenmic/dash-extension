import { PaymentRequestView } from '../../PaymentRequest'

export interface RequestTransferResponse extends PaymentRequestView {
  // The extension page where the user confirms or rejects this request.
  redirectUrl: string
}
