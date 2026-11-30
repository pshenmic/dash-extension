import { MessageSignatureStatus } from './enums/MessageSignatureStatus'

export interface MessageSignature {
  // Hash of the origin, the message and the address; the record is keyed by it.
  id: string
  // Website that asked.
  origin: string
  message: string
  // Core address of this wallet whose key signs.
  address: string
  status: MessageSignatureStatus
  // base64 of the compact signature, null until the user approves.
  signature: string | null
  error: string | null
}
