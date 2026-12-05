import { bytesToHex } from '../../utils/browser'
import type { RepositoryScope } from '../../types/RepositoryScope'
import type { StorageAdapter } from '../storage/storageAdapter'
import type { MessageSignaturesStoreSchema, MessageSignatureStoreSchema } from '../storage/storageSchema'
import { MessageSignatureStatus } from '../../types/enums/MessageSignatureStatus'
import type { MessageSignature } from '../../types/MessageSignature'
import {
  MAX_SIGNED_MESSAGE_LENGTH,
  MAX_STORED_MESSAGE_SIGNATURES,
  STATE_TRANSITION_PENDING_TTL_MS,
  STATE_TRANSITION_RESOLVED_TTL_MS
} from '../../constants'

// A request nobody answered is the leak: a popup closed with the X leaves the
// row pending forever, and the page stopped polling long before. The same
// windows a queued transition gets, for the same reason - the page gives up at
// MESSAGING_TIMEOUT either way, and a resolved row outlives it so the answer
// can still be read.
const isExpired = (request: MessageSignatureStoreSchema, now: number): boolean => {
  const since = request.resolvedAt ?? request.createdAt
  const ttl = request.resolvedAt == null ? STATE_TRANSITION_PENDING_TTL_MS : STATE_TRANSITION_RESOLVED_TTL_MS

  return now - since > ttl
}

const toMessageSignature = (request: MessageSignatureStoreSchema): MessageSignature => ({
  id: request.id,
  origin: request.origin,
  message: request.message,
  address: request.address,
  status: MessageSignatureStatus[request.status as keyof typeof MessageSignatureStatus],
  signature: request.signature,
  error: request.error
})

export class MessageSignaturesRepository {
  storageAdapter: StorageAdapter
  scope?: RepositoryScope

  constructor (storageAdapter: StorageAdapter, scope?: RepositoryScope) {
    this.storageAdapter = storageAdapter
    this.scope = scope
  }

  forScope (scope: RepositoryScope): MessageSignaturesRepository {
    return new MessageSignaturesRepository(this.storageAdapter, scope)
  }

  private async getStorageKey (): Promise<string> {
    const network = this.scope?.network ?? await this.storageAdapter.get('network') as string
    const walletId = this.scope?.walletId ?? await this.storageAdapter.get('currentWalletId') as string | null

    if (walletId == null) {
      throw new Error('Wallet is not chosen')
    }

    return `messageSignatures_${network}_${walletId}`
  }

  // Held while the user's answer is carried out, so a second answer waits
  // instead of signing again. Taken before the short queue lock, never after.
  async withLock<T> (id: string, operation: () => Promise<T>): Promise<T> {
    return await navigator.locks.request(`request:${await this.getStorageKey()}:${id}`, operation)
  }

  /**
   * Queues a request, or returns the one already waiting for the same message:
   * a page asks again to poll for its answer, and the request key is what makes
   * the second ask find the first rather than pile up records.
   *
   * Only the extension's backend writes here, so one lock over the stored
   * object is enough. The id a record is known by is random, so the id of a
   * window that expired can never act on the request that replaced it.
   */
  async create (requestKey: string, origin: string, message: string, address: string): Promise<MessageSignature> {
    if (message.length > MAX_SIGNED_MESSAGE_LENGTH) {
      throw new Error(`Message is too long: ${message.length} characters, maximum ${MAX_SIGNED_MESSAGE_LENGTH}`)
    }

    const storageKey = await this.getStorageKey()

    return await navigator.locks.request(`queue:${storageKey}`, async () => {
      const requests = (await this.storageAdapter.get(storageKey) ?? {}) as MessageSignaturesStoreSchema

      const now = Date.now()
      const existing = Object.values(requests).find(request => request.requestKey === requestKey && !isExpired(request, now))

      if (existing != null) {
        return toMessageSignature(existing)
      }

      const kept: MessageSignaturesStoreSchema = {}

      for (const [key, request] of Object.entries(requests)) {
        if (request.requestKey != null && !isExpired(request, now)) {
          kept[key] = request
        }
      }

      if (Object.keys(kept).length >= MAX_STORED_MESSAGE_SIGNATURES) {
        throw new Error('Too many signature requests are waiting for approval. Approve or reject them first.')
      }

      const id = bytesToHex(crypto.getRandomValues(new Uint8Array(32)))
      const request: MessageSignatureStoreSchema = {
        id,
        requestKey,
        origin,
        message,
        address,
        status: MessageSignatureStatus.pending,
        signature: null,
        error: null,
        createdAt: now,
        resolvedAt: null
      }

      kept[id] = request

      await this.storageAdapter.set(storageKey, kept)

      return toMessageSignature(request)
    })
  }

  async getById (id: string): Promise<MessageSignature | null> {
    const storageKey = await this.getStorageKey()
    const requests = (await this.storageAdapter.get(storageKey) ?? {}) as MessageSignaturesStoreSchema

    const request = requests[id]

    return request == null || request.requestKey == null || isExpired(request, Date.now()) ? null : toMessageSignature(request)
  }

  // The user approved: a compact signature, which carries its own key.
  async approve (id: string, signature: string): Promise<MessageSignature> {
    return await this.write(id, (request) => {
      request.status = MessageSignatureStatus.approved
      request.signature = signature
      request.error = null
    })
  }

  // The user said no, or signing failed. Either way the page stops waiting.
  async resolve (id: string, status: MessageSignatureStatus, error?: string): Promise<MessageSignature> {
    return await this.write(id, (request) => {
      request.status = status
      request.error = error ?? null
    })
  }

  private async write (id: string, change: (request: MessageSignatureStoreSchema) => void): Promise<MessageSignature> {
    const storageKey = await this.getStorageKey()

    return await navigator.locks.request(`queue:${storageKey}`, async () => {
      const requests = (await this.storageAdapter.get(storageKey) ?? {}) as MessageSignaturesStoreSchema

      const request = requests[id]

      if (request == null || request.requestKey == null) {
        throw new Error(`Signature request ${id} not found`)
      }

      if (isExpired(request, Date.now())) {
        throw new Error(`Signature request ${id} expired`)
      }
      if (request.status !== MessageSignatureStatus.pending) {
        throw new Error(`Signature request ${id} is already ${request.status}`)
      }

      change(request)
      request.resolvedAt = Date.now()

      await this.storageAdapter.set(storageKey, requests)

      return toMessageSignature(request)
    })
  }
}
