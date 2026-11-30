import { bytesToHex } from '../../utils/browser'
import type { RepositoryScope } from '../../types/RepositoryScope'
import type { StorageAdapter } from '../storage/storageAdapter'
import type {
  CoreTransactionSignaturesStoreSchema,
  CoreTransactionSignatureStoreSchema
} from '../storage/storageSchema'
import { CoreTransactionSignatureStatus } from '../../types/enums/CoreTransactionSignatureStatus'
import type { CoreTransactionSignature } from '../../types/CoreTransactionSignature'
import {
  MAX_SIGNED_CORE_TRANSACTION_HEX,
  MAX_STORED_CORE_TRANSACTION_SIGNATURES,
  STATE_TRANSITION_PENDING_TTL_MS,
  STATE_TRANSITION_RESOLVED_TTL_MS
} from '../../constants'

// A request nobody answered is the leak: a window closed with the X leaves the
// row pending forever, and the page stopped waiting long before. The same
// windows a queued transition gets, for the same reason.
const isExpired = (request: CoreTransactionSignatureStoreSchema, now: number): boolean => {
  const since = request.resolvedAt ?? request.createdAt
  const ttl = request.resolvedAt == null ? STATE_TRANSITION_PENDING_TTL_MS : STATE_TRANSITION_RESOLVED_TTL_MS

  return now - since > ttl
}

const toSignature = (request: CoreTransactionSignatureStoreSchema): CoreTransactionSignature => ({
  id: request.id,
  origin: request.origin,
  hex: request.hex,
  status: CoreTransactionSignatureStatus[request.status as keyof typeof CoreTransactionSignatureStatus],
  signedHex: request.signedHex,
  txid: request.txid,
  error: request.error
})

export class CoreTransactionSignaturesRepository {
  storageAdapter: StorageAdapter
  scope?: RepositoryScope

  constructor (storageAdapter: StorageAdapter, scope?: RepositoryScope) {
    this.storageAdapter = storageAdapter
    this.scope = scope
  }

  forScope (scope: RepositoryScope): CoreTransactionSignaturesRepository {
    return new CoreTransactionSignaturesRepository(this.storageAdapter, scope)
  }

  private async getStorageKey (): Promise<string> {
    const network = this.scope?.network ?? await this.storageAdapter.get('network') as string
    const walletId = this.scope?.walletId ?? await this.storageAdapter.get('currentWalletId') as string | null

    if (walletId == null) {
      throw new Error('Wallet is not chosen')
    }

    return `coreTransactionSignatures_${network}_${walletId}`
  }

  // Held while the user's answer is carried out, so a second answer waits
  // instead of signing again. Taken before the short queue lock, never after.
  async withLock<T> (id: string, operation: () => Promise<T>): Promise<T> {
    return await navigator.locks.request(`request:${await this.getStorageKey()}:${id}`, operation)
  }

  /**
   * Queues a request, or returns the one already waiting for the same
   * transaction: a page asks again to poll for its answer, and the request key
   * is what makes the second ask find the first rather than pile up records.
   *
   * Only the extension's backend writes here, so one lock over the stored
   * object is enough. The id a record is known by is random, so the id of a
   * window that expired can never act on the request that replaced it.
   */
  async create (requestKey: string, origin: string, hex: string): Promise<CoreTransactionSignature> {
    if (hex.length > MAX_SIGNED_CORE_TRANSACTION_HEX) {
      throw new Error(`Transaction is too large: ${hex.length} hex characters, maximum ${MAX_SIGNED_CORE_TRANSACTION_HEX}`)
    }

    const storageKey = await this.getStorageKey()

    return await navigator.locks.request(`queue:${storageKey}`, async () => {
      const requests = (await this.storageAdapter.get(storageKey) ?? {}) as CoreTransactionSignaturesStoreSchema

      const now = Date.now()
      const existing = Object.values(requests).find(request => request.requestKey === requestKey && !isExpired(request, now))

      if (existing != null) {
        return toSignature(existing)
      }

      const kept: CoreTransactionSignaturesStoreSchema = {}

      for (const [key, request] of Object.entries(requests)) {
        if (request.requestKey != null && !isExpired(request, now)) {
          kept[key] = request
        }
      }

      if (Object.keys(kept).length >= MAX_STORED_CORE_TRANSACTION_SIGNATURES) {
        throw new Error('Too many transactions are waiting to be signed. Approve or reject them first.')
      }

      const id = bytesToHex(crypto.getRandomValues(new Uint8Array(32)))
      const request: CoreTransactionSignatureStoreSchema = {
        id,
        requestKey,
        origin,
        hex,
        status: CoreTransactionSignatureStatus.pending,
        signedHex: null,
        txid: null,
        error: null,
        createdAt: now,
        resolvedAt: null
      }

      kept[id] = request

      await this.storageAdapter.set(storageKey, kept)

      return toSignature(request)
    })
  }

  async getById (id: string): Promise<CoreTransactionSignature | null> {
    const storageKey = await this.getStorageKey()
    const requests = (await this.storageAdapter.get(storageKey) ?? {}) as CoreTransactionSignaturesStoreSchema

    const request = requests[id]

    return request == null || request.requestKey == null || isExpired(request, Date.now()) ? null : toSignature(request)
  }

  // The user approved: the signed bytes and the id they will be known by.
  async approve (id: string, signedHex: string, txid: string): Promise<CoreTransactionSignature> {
    return await this.write(id, (request) => {
      request.status = CoreTransactionSignatureStatus.approved
      request.signedHex = signedHex
      request.txid = txid
      request.error = null
    })
  }

  // The user said no, or signing failed. Either way the page stops waiting.
  async resolve (id: string, status: CoreTransactionSignatureStatus, error?: string): Promise<CoreTransactionSignature> {
    return await this.write(id, (request) => {
      request.status = status
      request.error = error ?? null
    })
  }

  private async write (
    id: string,
    change: (request: CoreTransactionSignatureStoreSchema) => void
  ): Promise<CoreTransactionSignature> {
    const storageKey = await this.getStorageKey()

    return await navigator.locks.request(`queue:${storageKey}`, async () => {
      const requests = (await this.storageAdapter.get(storageKey) ?? {}) as CoreTransactionSignaturesStoreSchema

      const request = requests[id]

      if (request == null || request.requestKey == null) {
        throw new Error(`Transaction signature request ${id} not found`)
      }

      if (isExpired(request, Date.now())) {
        throw new Error(`Transaction signature request ${id} expired`)
      }
      if (request.status !== CoreTransactionSignatureStatus.pending) {
        throw new Error(`Transaction signature request ${id} is already ${request.status}`)
      }

      change(request)
      request.resolvedAt = Date.now()

      await this.storageAdapter.set(storageKey, requests)

      return toSignature(request)
    })
  }
}
