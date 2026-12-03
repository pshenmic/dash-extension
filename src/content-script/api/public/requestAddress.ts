import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { EventData } from '../../../types/EventData'
import { AddressRequestsRepository } from '../../repository/AddressRequestsRepository'
import { AddressRequestType } from '../../../types/enums/AddressRequestType'
import { RequestAddressPayload } from '../../../types/messages/payloads/RequestAddressPayload'
import { RequestAddressResponse } from '../../../types/messages/response/RequestAddressResponse'
import { addressRequestId } from '../../../utils/addressRequest'

/**
 * Queues a website's ask for an address of this wallet.
 *
 * Connecting says nothing about addresses: a website that needs one asks for it
 * here, when it needs it, and the user decides then. That keeps the question
 * specific - this origin, this kind, these coins - and leaves nothing for the
 * website to hold that can go stale.
 *
 * `receive` is an address to be paid, the one a refund or a payout goes to.
 * `send` names coins the website may spend: the user picks them from their own
 * addresses, and only what they picked is handed over. No balance crosses this
 * boundary either way - the figures that help them choose stay on the screen.
 */
export class RequestAddressHandler implements PublicAPIHandler {
  addressRequestsRepository: AddressRequestsRepository

  constructor (addressRequestsRepository: AddressRequestsRepository) {
    this.addressRequestsRepository = addressRequestsRepository
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<RequestAddressResponse> {
    const payload: RequestAddressPayload = event.payload

    const id = addressRequestId(context.origin, payload.type)

    // Asking again is how a page polls, so an existing request comes back
    // rather than being queued a second time.
    const request = await this.addressRequestsRepository.create(id, context.origin, payload.type)

    return {
      request,
      redirectUrl: `chrome-extension://${chrome.runtime.id}/index.html#/request-address/${id}`
    }
  }

  validatePayload (payload: RequestAddressPayload): null | string {
    if (!Object.values(AddressRequestType).includes(payload?.type)) {
      return `type must be one of ${Object.values(AddressRequestType).join(', ')}`
    }

    return null
  }
}
