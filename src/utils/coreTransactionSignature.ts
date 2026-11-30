import type { RepositoryScope } from '../types/RepositoryScope'
import hash from 'hash.js'
import { hexToBytes } from './browser'

/**
 * Deterministic lookup key for the request data, origin and wallet/network.
 * Polling finds the active instance by this key in the bounded backend queue.
 * Each new instance has its own secure random id, unrelated to this key.
 */
export const coreTransactionSignatureKey = (origin: string, hex: string, scope?: RepositoryScope): string =>
  hash.sha256().update(hexToBytes(hex)).update(JSON.stringify([origin, scope?.network, scope?.walletId])).digest('hex')
