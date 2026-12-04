import type { StorageAdapter } from '../storage/storageAdapter'
import type { AddressRequestsStoreSchema, AddressRequestStoreSchema } from '../storage/storageSchema'
import { AddressRequestStatus } from '../../types/enums/AddressRequestStatus'
import { AddressRequestType } from '../../types/enums/AddressRequestType'
import type { AddressRequest } from '../../types/AddressRequest'
import {
  ADDRESS_REQUEST_PENDING_TTL_MS,
  ADDRESS_REQUEST_RESOLVED_TTL_MS,
  MAX_STORED_ADDRESS_REQUESTS
} from '../../constants'

// A request nobody answered is the leak: a window closed with the X leaves the
// row pending forever, and the page stopped polling long before. An answered
// row expires much sooner - once the page's own timeout has passed, the answer
// is nobody's, and the next ask is a fresh question for the user to decide.
const isExpired = (request: AddressRequestStoreSchema, now: number): boolean => {
  const since = request.resolvedAt ?? request.createdAt
  const ttl = request.resolvedAt == null ? ADDRESS_REQUEST_PENDING_TTL_MS : ADDRESS_REQUEST_RESOLVED_TTL_MS

  return now - since > ttl
}

const toAddressRequest = (request: AddressRequestStoreSchema): AddressRequest => ({
  id: request.id,
  origin: request.origin,
  type: AddressRequestType[request.type as keyof typeof AddressRequestType],
  status: AddressRequestStatus[request.status as keyof typeof AddressRequestStatus],
  addresses: request.addresses,
  error: request.error
})

export class AddressRequestsRepository {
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

    return `addressRequests_${network}_${walletId}`
  }

  /**
   * Queues a request, or returns the one already queued for this origin and
   * kind.
   *
   * A page asks again to poll for the answer, so asking twice must not pile up
   * records or open a second window: the id is the hash of the question, which
   * makes the second ask find the first.
   */
  async create (id: string, origin: string, type: AddressRequestType): Promise<AddressRequest> {
    const storageKey = await this.getStorageKey()
    const requests = (await this.storageAdapter.get(storageKey) ?? {}) as AddressRequestsStoreSchema

    const now = Date.now()
    const existing = requests[id]

    if (existing != null && !isExpired(existing, now)) {
      return toAddressRequest(existing)
    }

    const kept: AddressRequestsStoreSchema = {}

    for (const [key, request] of Object.entries(requests)) {
      if (!isExpired(request, now)) {
        kept[key] = request
      }
    }

    if (Object.keys(kept).length >= MAX_STORED_ADDRESS_REQUESTS) {
      throw new Error('Too many address requests are waiting for approval. Approve or reject them first.')
    }

    const request: AddressRequestStoreSchema = {
      id,
      origin,
      type,
      status: AddressRequestStatus.pending,
      addresses: null,
      error: null,
      createdAt: now,
      resolvedAt: null
    }

    kept[id] = request

    await this.storageAdapter.set(storageKey, kept)

    return toAddressRequest(request)
  }

  async getById (id: string): Promise<AddressRequest | null> {
    const storageKey = await this.getStorageKey()
    const requests = (await this.storageAdapter.get(storageKey) ?? {}) as AddressRequestsStoreSchema

    const request = requests[id]

    return request == null ? null : toAddressRequest(request)
  }

  // The user picked these addresses, and the website gets exactly them.
  async approve (id: string, addresses: string[]): Promise<AddressRequest> {
    return await this.write(id, (request) => {
      request.status = AddressRequestStatus.approved
      request.addresses = addresses
      request.error = null
    })
  }

  // The user said no, or the candidates could not be read. Either way the page
  // stops waiting.
  async resolve (id: string, status: AddressRequestStatus, error?: string): Promise<AddressRequest> {
    return await this.write(id, (request) => {
      request.status = status
      request.error = error ?? null
    })
  }

  private async write (id: string, change: (request: AddressRequestStoreSchema) => void): Promise<AddressRequest> {
    const storageKey = await this.getStorageKey()
    const requests = (await this.storageAdapter.get(storageKey) ?? {}) as AddressRequestsStoreSchema

    const request = requests[id]

    if (request == null) {
      throw new Error(`Address request ${id} not found`)
    }

    change(request)
    request.resolvedAt = Date.now()

    await this.storageAdapter.set(storageKey, requests)

    return toAddressRequest(request)
  }
}
