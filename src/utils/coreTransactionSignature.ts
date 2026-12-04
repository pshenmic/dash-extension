import hash from 'hash.js'
import { hexToBytes } from './browser'

export const coreTransactionSignatureId = (origin: string, hex: string, attemptId?: string): string => {
  const requestHash = hash.sha256().update(hexToBytes(hex)).update(origin)
  if (attemptId != null) requestHash.update(`|${attemptId}`)
  return requestHash.digest('hex')
}
