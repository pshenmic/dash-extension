import { CoreTransactionSignature } from '../../CoreTransactionSignature'

export interface RequestCoreTransactionSignatureResponse {
  request: CoreTransactionSignature
  // Where the approval screen lives. The page opens it once and then polls.
  redirectUrl: string
}
