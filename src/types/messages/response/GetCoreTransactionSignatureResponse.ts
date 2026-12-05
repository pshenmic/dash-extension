import { CoreTransactionSignature, CoreTransactionSummary } from '../../CoreTransactionSignature'

export interface GetCoreTransactionSignatureResponse {
  request: CoreTransactionSignature
  // What the wallet read out of the transaction itself, for the screen to show.
  // Null when it cannot be read at all - then `request.error` says why, and
  // there is nothing to approve.
  summary: CoreTransactionSummary | null
}
