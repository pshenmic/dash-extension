import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { EventData } from '../../../types/EventData'
import { AddressRequestType } from '../../../types/enums/AddressRequestType'
import { AddressRequestsRepository } from '../../repository/AddressRequestsRepository'
import { WalletRepository } from '../../repository/WalletRepository'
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
  walletRepository: WalletRepository

  constructor (addressRequestsRepository: AddressRequestsRepository, walletRepository: WalletRepository) {
    this.addressRequestsRepository = addressRequestsRepository
    this.walletRepository = walletRepository
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<RequestAddressResponse> {
    const payload: RequestAddressPayload = event.payload
    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet loaded in the extension')
    }

    // Stored under the wallet it was asked of: the approval screen reads and
    // answers it under that wallet only.
    const repository = this.addressRequestsRepository.forScope({ network: wallet.network, walletId: wallet.walletId })

    // A page asks again to poll for its answer, and the same id finds the
    // request the first ask made.
    const id = addressRequestId(context.origin, payload.type)

    let request = await repository.getById(id)

    if (request == null) {
      request = await repository.create(id, context.origin, payload.type)
    }

    return {
      request,
      redirectUrl: `chrome-extension://${chrome.runtime.id}/index.html#/request-address/${request.id}`
    }
  }

  validatePayload (payload: RequestAddressPayload): null | string {
    if (!Object.values(AddressRequestType).includes(payload?.type)) {
      return `type must be one of ${Object.values(AddressRequestType).join(', ')}`
    }

    return null
  }
}
