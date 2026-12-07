import hash from 'hash.js'
import { utf8ToBytes } from './browser'

// The id a website's request is stored under: the origin that asked, the
// message and the address. A page asks again to poll for its answer, and the
// same id is how the second ask finds the request the first one made. The
// three are framed as JSON so that no split of one into another collides.
export const messageSignatureId = (origin: string, message: string, address: string): string =>
  hash.sha256().update(utf8ToBytes(JSON.stringify([origin, message, address]))).digest('hex')
