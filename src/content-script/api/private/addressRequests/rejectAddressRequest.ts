import { APIHandler } from '../../APIHandler'
import { EventData } from '../../../../types/EventData'
import { AddressRequest } from '../../../../types/AddressRequest'
import { AddressRequestStatus } from '../../../../types/enums/AddressRequestStatus'
import { RejectAddressRequestPayload } from '../../../../types/messages/payloads/RejectAddressRequestPayload'
import { AddressRequestsRepository } from '../../../repository/AddressRequestsRepository'

// The user said no. The record is resolved rather than removed so the website
// polling for an answer gets one instead of waiting out its own timeout.
export class RejectAddressRequestHandler implements APIHandler {
  addressRequestsRepository: AddressRequestsRepository

  constructor (addressRequestsRepository: AddressRequestsRepository) {
    this.addressRequestsRepository = addressRequestsRepository
  }

  async handle (event: EventData): Promise<AddressRequest> {
    const payload: RejectAddressRequestPayload = event.payload

    return await this.addressRequestsRepository.withLock(payload.id, async () => {
      const request = await this.addressRequestsRepository.getById(payload.id)

      if (request == null) {
        throw new Error(`Address request ${payload.id} not found`)
      }

      if (request.status !== AddressRequestStatus.pending) {
        throw new Error(`Address request ${payload.id} is already ${request.status}`)
      }

      return await this.addressRequestsRepository.resolve(payload.id, AddressRequestStatus.rejected)
    })
  }

  validatePayload (payload: RejectAddressRequestPayload): null | string {
    if (typeof payload?.id !== 'string' || payload.id.length === 0) {
      return 'ID is required'
    }

    return null
  }
}
