import type { RepositoryScope } from '../../types/RepositoryScope'
import type { StorageAdapter } from '../storage/storageAdapter'
import type { AddressRequestStoreSchema } from '../storage/storageSchema'
import { AddressRequestStatus } from '../../types/enums/AddressRequestStatus'
import { AddressRequestType } from '../../types/enums/AddressRequestType'
import type { AddressRequest } from '../../types/AddressRequest'
import { ADDRESS_REQUEST_PENDING_TTL_MS, ADDRESS_REQUEST_RESOLVED_TTL_MS } from '../../constants'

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

/**
 * Websites' asks for an address of this wallet, one storage key each.
 *
 * A request is written by two contexts: the content script of the website that
 * asked creates it, and the backend records the user's answer. One key per
 * request keeps a write to one from ever overwriting another, the way payment
 * requests are kept. The website's side never writes a request after creating
 * it.
 */
export class AddressRequestsRepository {
  storageAdapter: StorageAdapter
  scope?: RepositoryScope

  constructor (storageAdapter: StorageAdapter, scope?: RepositoryScope) {
    this.storageAdapter = storageAdapter
    this.scope = scope
  }

  forScope (scope: RepositoryScope): AddressRequestsRepository {
    return new AddressRequestsRepository(this.storageAdapter, scope)
  }

  private async getStorageKey (id: string): Promise<string> {
    const network = this.scope?.network ?? await this.storageAdapter.get('network') as string
    const walletId = this.scope?.walletId ?? await this.storageAdapter.get('currentWalletId') as string | null

    if (walletId == null) {
      throw new Error('Wallet is not chosen')
    }

    return `addressRequest_${network}_${walletId}_${id}`
  }

  async create (id: string, origin: string, type: AddressRequestType): Promise<AddressRequest> {
    const request: AddressRequestStoreSchema = {
      id,
      origin,
      type,
      status: AddressRequestStatus.pending,
      addresses: null,
      error: null,
      createdAt: Date.now(),
      resolvedAt: null
    }

    await this.storageAdapter.set(await this.getStorageKey(id), request)

    return toAddressRequest(request)
  }

  // An expired request reads as gone, so asking again starts a new one.
  async getById (id: string): Promise<AddressRequest | null> {
    const request = await this.storageAdapter.get(await this.getStorageKey(id)) as AddressRequestStoreSchema | null

    return request == null || isExpired(request, Date.now()) ? null : toAddressRequest(request)
  }

  // Held by the backend while the user's answer is carried out, so a second
  // answer waits instead of revealing an address again.
  async withLock<T> (id: string, operation: () => Promise<T>): Promise<T> {
    return await navigator.locks.request(await this.getStorageKey(id), operation)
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
    const storageKey = await this.getStorageKey(id)
    const request = await this.storageAdapter.get(storageKey) as AddressRequestStoreSchema | null

    if (request == null || isExpired(request, Date.now())) {
      throw new Error(`Address request ${id} not found`)
    }

    if (request.status !== AddressRequestStatus.pending) {
      throw new Error(`Address request ${id} is already ${request.status}`)
    }

    change(request)
    request.resolvedAt = Date.now()

    await this.storageAdapter.set(storageKey, request)

    return toAddressRequest(request)
  }
}
