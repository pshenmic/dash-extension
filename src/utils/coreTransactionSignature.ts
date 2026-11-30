import hash from 'hash.js'
import { hexToBytes } from './browser'

/**
 * The id a signing request is stored under: the hash of the transaction the
 * website sent, together with the origin that sent it.
 *
 * Content-addressed on purpose. A page polls by asking for the same signature
 * again, and the poll has to find the record it already made rather than queue
 * another one. The id is derived here and never taken from the page, and the
 * origin is in it so two websites asking for the same bytes are two requests.
 */
export const coreTransactionSignatureId = (origin: string, hex: string): string =>
  hash.sha256().update(hexToBytes(hex)).update(origin).digest('hex')
