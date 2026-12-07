import hash from 'hash.js'
import { hexToBytes } from './browser'

// The id a website's request is stored under: the transaction and the origin
// that asked. A page asks again to poll for its answer, and the same id is how
// the second ask finds the request the first one made.
export const coreTransactionSignatureId = (origin: string, hex: string): string =>
  hash.sha256().update(hexToBytes(hex)).update(origin).digest('hex')
