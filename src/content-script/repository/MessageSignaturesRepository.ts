import type { RepositoryScope } from '../../types/RepositoryScope'
import type { StorageAdapter } from '../storage/storageAdapter'
import type { MessageSignatureStoreSchema } from '../storage/storageSchema'
import { MessageSignatureStatus } from '../../types/enums/MessageSignatureStatus'
import type { MessageSignature } from '../../types/MessageSignature'
import { STATE_TRANSITION_PENDING_TTL_MS, STATE_TRANSITION_RESOLVED_TTL_MS } from '../../constants'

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

/**
 * Messages websites asked this wallet to sign, one storage key each.
 *
 * A request is written by two contexts: the content script of the website that
 * asked creates it, and the backend records the user's answer. One key per
 * request keeps a write to one from ever overwriting another, the way payment
 * requests are kept. The website's side never writes a request after creating
 * it.
 */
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

  private async getStorageKey (id: string): Promise<string> {
    const network = this.scope?.network ?? await this.storageAdapter.get('network') as string
    const walletId = this.scope?.walletId ?? await this.storageAdapter.get('currentWalletId') as string | null

    if (walletId == null) {
      throw new Error('Wallet is not chosen')
    }

    return `messageSignature_${network}_${walletId}_${id}`
  }

  async create (id: string, origin: string, message: string, address: string): Promise<MessageSignature> {
    const request: MessageSignatureStoreSchema = {
      id,
      origin,
      message,
      address,
      status: MessageSignatureStatus.pending,
      signature: null,
      error: null,
      createdAt: Date.now(),
      resolvedAt: null
    }

    await this.storageAdapter.set(await this.getStorageKey(id), request)

    return toMessageSignature(request)
  }

  // An expired request reads as gone, so asking again starts a new one.
  async getById (id: string): Promise<MessageSignature | null> {
    const request = await this.storageAdapter.get(await this.getStorageKey(id)) as MessageSignatureStoreSchema | null

    return request == null || isExpired(request, Date.now()) ? null : toMessageSignature(request)
  }

  // Held by the backend while the user's answer is carried out, so a second
  // answer waits instead of signing again.
  async withLock<T> (id: string, operation: () => Promise<T>): Promise<T> {
    return await navigator.locks.request(await this.getStorageKey(id), operation)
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
    const storageKey = await this.getStorageKey(id)
    const request = await this.storageAdapter.get(storageKey) as MessageSignatureStoreSchema | null

    if (request == null || isExpired(request, Date.now())) {
      throw new Error(`Signature request ${id} not found`)
    }

    if (request.status !== MessageSignatureStatus.pending) {
      throw new Error(`Signature request ${id} is already ${request.status}`)
    }

    change(request)
    request.resolvedAt = Date.now()

    await this.storageAdapter.set(storageKey, request)

    return toMessageSignature(request)
  }
}
