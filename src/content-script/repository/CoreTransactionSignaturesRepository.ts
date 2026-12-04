import type { StorageAdapter } from '../storage/storageAdapter'
import type {
  CoreTransactionSignaturesStoreSchema,
  CoreTransactionSignatureStoreSchema
} from '../storage/storageSchema'
import { CoreTransactionSignatureStatus } from '../../types/enums/CoreTransactionSignatureStatus'
import type { CoreTransactionSignature } from '../../types/CoreTransactionSignature'
import {
  MAX_SIGNED_CORE_TRANSACTION_HEX,
  MAX_STORED_CORE_TRANSACTION_SIGNATURE_BYTES,
  MAX_STORED_CORE_TRANSACTION_SIGNATURES,
  MESSAGING_TIMEOUT,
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

function fitStore (requests: CoreTransactionSignaturesStoreSchema, request: CoreTransactionSignatureStoreSchema, now: number, reservePending: boolean): CoreTransactionSignaturesStoreSchema {
  const kept = new Map(Object.entries(requests).filter(([id, entry]) => id !== request.id && !isExpired(entry, now)))
  kept.set(request.id, request)

  const encoder = new TextEncoder()
  const sizeOf = (entry: CoreTransactionSignatureStoreSchema): number => {
    // A Core input grows by at most a standard P2PKH unlocking script when signed.
    const reserved = reservePending && entry.status === CoreTransactionSignatureStatus.pending ? 4 * entry.hex.length : 0
    return encoder.encode(JSON.stringify(entry)).length + entry.id.length + 4 + reserved
  }
  let size = [...kept.values()].reduce((total, entry) => total + sizeOf(entry), 2)

  // Keep active requests and results the page may still be polling for.
  const evictable = [...kept.values()]
    .filter(entry => entry.resolvedAt != null && now - entry.resolvedAt > MESSAGING_TIMEOUT)
    .sort((left, right) => (left.resolvedAt ?? now) - (right.resolvedAt ?? now))

  while (kept.size > MAX_STORED_CORE_TRANSACTION_SIGNATURES || size > MAX_STORED_CORE_TRANSACTION_SIGNATURE_BYTES) {
    const oldest = evictable.shift()
    if (oldest == null) {
      throw new Error('Too many recent transaction signing requests. Try again in a few minutes.')
    }

    kept.delete(oldest.id)
    size -= sizeOf(oldest)
  }

  return Object.fromEntries(kept)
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

  constructor (storageAdapter: StorageAdapter) {
    this.storageAdapter = storageAdapter
  }

  private async getStorageKey (): Promise<string> {
    const network = await this.storageAdapter.get('network') as string
    const walletId = await this.storageAdapter.get('currentWalletId') as string | null

    if (walletId == null) {
      throw new Error('Wallet is not chosen')
    }

    return `coreTransactionSignatures_${network}_${walletId}`
  }

  async create (id: string, origin: string, hex: string): Promise<CoreTransactionSignature> {
    if (hex.length > MAX_SIGNED_CORE_TRANSACTION_HEX) {
      throw new Error(`Transaction is too large: ${hex.length} hex characters, maximum ${MAX_SIGNED_CORE_TRANSACTION_HEX}`)
    }

    return await this.update(requests => {
      const now = Date.now()
      const existing = requests[id]

      if (existing != null && !isExpired(existing, now)) {
        return { request: existing }
      }

      const request: CoreTransactionSignatureStoreSchema = {
        id,
        origin,
        hex,
        status: CoreTransactionSignatureStatus.pending,
        signedHex: null,
        txid: null,
        error: null,
        createdAt: now,
        resolvedAt: null
      }

      return { request, replacement: fitStore(requests, request, now, true) }
    })
  }

  async getById (id: string): Promise<CoreTransactionSignature | null> {
    const storageKey = await this.getStorageKey()
    const requests = (await this.storageAdapter.get(storageKey) ?? {}) as CoreTransactionSignaturesStoreSchema

    const request = requests[id]

    return request == null ? null : toSignature(request)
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
    return await this.update(requests => {
      const current = requests[id]

      if (current == null) {
        throw new Error(`Transaction signature request ${id} not found`)
      }

      if (current.status !== CoreTransactionSignatureStatus.pending) {
        throw new Error(`Transaction signature request ${id} is already ${current.status}`)
      }

      const now = Date.now()
      const request = { ...current, resolvedAt: now }
      change(request)
      const replacement = request.signedHex == null
        ? { ...requests, [id]: request }
        : fitStore(requests, request, now, false)
      return { request, replacement }
    })
  }

  private async update (mutate: (requests: CoreTransactionSignaturesStoreSchema) => {
    request: CoreTransactionSignatureStoreSchema
    replacement?: CoreTransactionSignaturesStoreSchema
  }): Promise<CoreTransactionSignature> {
    const storageKey = await this.getStorageKey()
    const { replaceIfUnchanged } = this.storageAdapter
    if (replaceIfUnchanged == null) throw new Error('Conditional storage replacement is unavailable')

    for (;;) {
      const current = await this.storageAdapter.get(storageKey) as CoreTransactionSignaturesStoreSchema | null
      const { request, replacement } = mutate(current ?? {})
      if (replacement == null || await replaceIfUnchanged(storageKey, current, replacement)) {
        return toSignature(request)
      }
    }
  }
}
