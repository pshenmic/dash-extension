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

  constructor (storageAdapter: StorageAdapter) {
    this.storageAdapter = storageAdapter
  }

  private async getStorageKey (): Promise<string> {
    const network = await this.storageAdapter.get('network') as string
    const walletId = await this.storageAdapter.get('currentWalletId') as string | null

    if (walletId == null) {
      throw new Error('Wallet is not chosen')
    }

    return `messageSignatures_${network}_${walletId}`
  }

  /**
   * Queues a request, or returns the one already queued for the same message.
   *
   * A page asks again to poll for the answer, so asking twice must not pile up
   * records: the id is the hash of what would be signed, which makes the second
   * ask find the first.
   */
  async create (id: string, origin: string, message: string, address: string): Promise<MessageSignature> {
    if (message.length > MAX_SIGNED_MESSAGE_LENGTH) {
      throw new Error(`Message is too long: ${message.length} characters, maximum ${MAX_SIGNED_MESSAGE_LENGTH}`)
    }

    const storageKey = await this.getStorageKey()
    const requests = (await this.storageAdapter.get(storageKey) ?? {}) as MessageSignaturesStoreSchema

    const now = Date.now()
    const existing = requests[id]

    if (existing != null && !isExpired(existing, now)) {
      return toMessageSignature(existing)
    }

    const kept: MessageSignaturesStoreSchema = {}

    for (const [key, request] of Object.entries(requests)) {
      if (!isExpired(request, now)) {
        kept[key] = request
      }
    }

    if (Object.keys(kept).length >= MAX_STORED_MESSAGE_SIGNATURES) {
      throw new Error('Too many signature requests are waiting for approval. Approve or reject them first.')
    }

    const request: MessageSignatureStoreSchema = {
      id,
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
  }

  async getById (id: string): Promise<MessageSignature | null> {
    const storageKey = await this.getStorageKey()
    const requests = (await this.storageAdapter.get(storageKey) ?? {}) as MessageSignaturesStoreSchema

    const request = requests[id]

    return request == null ? null : toMessageSignature(request)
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
    const requests = (await this.storageAdapter.get(storageKey) ?? {}) as MessageSignaturesStoreSchema

    const request = requests[id]

    if (request == null) {
      throw new Error(`Signature request ${id} not found`)
    }

    change(request)
    request.resolvedAt = Date.now()

    await this.storageAdapter.set(storageKey, requests)

    return toMessageSignature(request)
  }
}
