import hash from 'hash.js'
import { utf8ToBytes } from './browser'
import { AddressRequestType } from '../types/enums/AddressRequestType'

/**
 * The id an address request is stored under: the hash of the origin and the
 * kind of address asked for.
 *
 * Content-addressed for the same reason a signature request is. A page polls by
 * asking again, and the poll has to find the record it already made rather than
 * queue another one and open a second window. One request per origin and kind
 * at a time follows from that, which is also what the user expects to see.
 *
 * The id is derived here and never taken from the page.
 */
export const addressRequestId = (origin: string, type: AddressRequestType): string =>
  hash.sha256().update(utf8ToBytes(`${origin}\n${type}`)).digest('hex')
