import type { RepositoryScope } from '../../types/RepositoryScope'
import type { StorageAdapter } from '../storage/storageAdapter'
import type { CoreTransactionSignatureStoreSchema } from '../storage/storageSchema'
import { CoreTransactionSignatureStatus } from '../../types/enums/CoreTransactionSignatureStatus'
import type { CoreTransactionSignature } from '../../types/CoreTransactionSignature'
import { STATE_TRANSITION_PENDING_TTL_MS, STATE_TRANSITION_RESOLVED_TTL_MS } from '../../constants'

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

/**
 * Transactions websites asked this wallet to sign, one storage key each.
 *
 * A request is written by two contexts: the content script of the website that
 * asked creates it, and the backend records the user's answer. One key per
 * request keeps a write to one from ever overwriting another, the way payment
 * requests are kept. The website's side never writes a request after creating
 * it.
 */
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

  private async getStorageKey (id: string): Promise<string> {
    const network = this.scope?.network ?? await this.storageAdapter.get('network') as string
    const walletId = this.scope?.walletId ?? await this.storageAdapter.get('currentWalletId') as string | null

    if (walletId == null) {
      throw new Error('Wallet is not chosen')
    }

    return `coreTransactionSignature_${network}_${walletId}_${id}`
  }

  async create (id: string, origin: string, hex: string): Promise<CoreTransactionSignature> {
    const request: CoreTransactionSignatureStoreSchema = {
      id,
      origin,
      hex,
      status: CoreTransactionSignatureStatus.pending,
      signedHex: null,
      txid: null,
      error: null,
      createdAt: Date.now(),
      resolvedAt: null
    }

    await this.storageAdapter.set(await this.getStorageKey(id), request)

    return toSignature(request)
  }

  // An expired request reads as gone, so asking again starts a new one.
  async getById (id: string): Promise<CoreTransactionSignature | null> {
    const request = await this.storageAdapter.get(await this.getStorageKey(id)) as CoreTransactionSignatureStoreSchema | null

    return request == null || isExpired(request, Date.now()) ? null : toSignature(request)
  }

  // Held by the backend while the user's answer is carried out, so a second
  // answer waits instead of signing again.
  async withLock<T> (id: string, operation: () => Promise<T>): Promise<T> {
    return await navigator.locks.request(await this.getStorageKey(id), operation)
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
    const storageKey = await this.getStorageKey(id)
    const request = await this.storageAdapter.get(storageKey) as CoreTransactionSignatureStoreSchema | null

    if (request == null || isExpired(request, Date.now())) {
      throw new Error(`Transaction signature request ${id} not found`)
    }

    if (request.status !== CoreTransactionSignatureStatus.pending) {
      throw new Error(`Transaction signature request ${id} is already ${request.status}`)
    }

    change(request)
    request.resolvedAt = Date.now()

    await this.storageAdapter.set(storageKey, request)

    return toSignature(request)
  }
}
