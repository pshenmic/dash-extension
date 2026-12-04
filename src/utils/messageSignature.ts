import hash from 'hash.js'
import { utf8ToBytes } from './browser'

/**
 * The id a signature request is stored under: the hash of the origin, the
 * message and the address asked to sign it.
 *
 * Content-addressed on purpose. A page polls by asking for the same signature
 * again, and the poll has to find the record it already made rather than queue
 * another one - the same reason a transition is keyed by its own hash. The
 * address is part of it so that the same message asked of two addresses is two
 * requests. The id is derived here and never taken from the page.
 *
 * What the key actually signs is not built here: it is the Dash standard
 * message format, which dash-core-sdk's `signMessage` produces.
 */
export const messageSignatureId = (origin: string, message: string, address: string): string =>
  hash.sha256().update(utf8ToBytes(`${origin}\n${message}\n${address}`)).digest('hex')
