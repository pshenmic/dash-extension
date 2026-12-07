import hash from 'hash.js'
import { utf8ToBytes } from './browser'
import { AddressRequestType } from '../types/enums/AddressRequestType'

// The id a website's request is stored under: the origin that asked and the
// kind of address. A page asks again to poll for its answer, and the same id is
// how the second ask finds the request the first one made.
export const addressRequestId = (origin: string, type: AddressRequestType): string =>
  hash.sha256().update(utf8ToBytes(JSON.stringify([origin, type]))).digest('hex')
