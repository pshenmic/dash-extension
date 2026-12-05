import type { RepositoryScope } from '../types/RepositoryScope'
import hash from 'hash.js'
import { utf8ToBytes } from './browser'
import { AddressRequestType } from '../types/enums/AddressRequestType'

/**
 * Deterministic lookup key for the request data, origin and wallet/network.
 * Polling finds the active instance by this key in the bounded backend queue.
 * Each new instance has its own secure random id, unrelated to this key.
 */
export const addressRequestKey = (origin: string, type: AddressRequestType, scope?: RepositoryScope): string =>
  hash.sha256().update(utf8ToBytes(JSON.stringify([origin, type, scope?.network, scope?.walletId]))).digest('hex')
