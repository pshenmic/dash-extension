import type { APIHandler } from '../../APIHandler'
import type { EventData } from '../../../../types/EventData'
import type { RepositoryScope } from '../../../../types/RepositoryScope'
import { MessagingMethods } from '../../../../types/enums/MessagingMethods'
import { AddressRequestType } from '../../../../types/enums/AddressRequestType'
import { AddressRequestsRepository } from '../../../repository/AddressRequestsRepository'
import { AppConnectRepository } from '../../../repository/AppConnectRepository'
import { authorizeOrigin } from '../../authorizeOrigin'
import { addressRequestKey } from '../../../../utils/addressRequest'
import type { AddressRequest } from '../../../../types/AddressRequest'

interface QueuePayload { type: AddressRequestType, origin: string, scope: RepositoryScope }

// Writes a website's request into the queue. Only the extension's backend runs
// this, so every record is written under one lock. The origin and the wallet
// come from the public handler that authorized them, never from the page, and
// the connection is checked again here, where the record is actually made.
export class QueueAddressRequestHandler implements APIHandler {
  constructor (private readonly repository: AddressRequestsRepository, private readonly connections: AppConnectRepository) {}

  async handle (event: EventData): Promise<AddressRequest> {
    const { type, origin, scope }: QueuePayload = event.payload
    await authorizeOrigin(MessagingMethods.REQUEST_ADDRESS, this.connections.forScope(scope), origin)
    const requestKey = addressRequestKey(origin, type, scope)
    return await this.repository.forScope(scope).create(requestKey, origin, type)
  }

  validatePayload (payload: QueuePayload): string | null {
    if (typeof payload?.origin !== 'string' || payload.origin.length === 0 ||
        !['testnet', 'mainnet'].includes(payload.scope?.network) ||
        typeof payload.scope?.walletId !== 'string' || payload.scope.walletId.length === 0) {
      return 'Trusted origin and wallet scope are required'
    }
    if (!Object.values(AddressRequestType).includes(payload.type)) {
      return 'A receive or send request type is required'
    }
    return null
  }
}
