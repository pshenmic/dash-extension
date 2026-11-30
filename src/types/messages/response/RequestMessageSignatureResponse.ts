import { MessageSignature } from '../../MessageSignature'

export interface RequestMessageSignatureResponse {
  request: MessageSignature
  // Where the approval screen lives. The page opens it once and then polls.
  redirectUrl: string
}
