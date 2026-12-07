import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { EventData } from '../../../types/EventData'
import { MessageSignaturesRepository } from '../../repository/MessageSignaturesRepository'
import { WalletRepository } from '../../repository/WalletRepository'
import { SignMessagePayload } from '../../../types/messages/payloads/SignMessagePayload'
import { SignMessageResponse } from '../../../types/messages/response/SignMessageResponse'
import { messageSignatureId } from '../../../utils/messageSignature'
import { MAX_SIGNED_MESSAGE_LENGTH } from '../../../constants'

/**
 * Queues a website's ask for a signature by one of the wallet's own Core
 * addresses.
 *
 * This is what a swap needs: proof that the address it was handed for a refund
 * belongs to the user it is talking to. The signature is the Dash standard
 * message format, so the website verifies it with whatever it already has.
 *
 * The address is taken as given here: this scope holds no xpub and cannot tell
 * whether the wallet derives it. That is checked where the key is derived, and
 * the user sees the address on the approval screen either way.
 */
export class SignMessageHandler implements PublicAPIHandler {
  messageSignaturesRepository: MessageSignaturesRepository
  walletRepository: WalletRepository

  constructor (messageSignaturesRepository: MessageSignaturesRepository, walletRepository: WalletRepository) {
    this.messageSignaturesRepository = messageSignaturesRepository
    this.walletRepository = walletRepository
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<SignMessageResponse> {
    const payload: SignMessagePayload = event.payload
    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet loaded in the extension')
    }

    // Stored under the wallet it was asked of: the approval screen reads and
    // answers it under that wallet only.
    const repository = this.messageSignaturesRepository.forScope({ network: wallet.network, walletId: wallet.walletId })

    // A page asks again to poll for its answer, and the same id finds the
    // request the first ask made.
    const id = messageSignatureId(context.origin, payload.message, payload.address)

    let request = await repository.getById(id)

    if (request == null) {
      request = await repository.create(id, context.origin, payload.message, payload.address)
    }

    return {
      request,
      redirectUrl: `chrome-extension://${chrome.runtime.id}/index.html#/sign-message/${request.id}`
    }
  }

  validatePayload (payload: SignMessagePayload): null | string {
    if (typeof payload?.message !== 'string' || payload.message.length === 0) {
      return 'Message must be a non-empty string'
    }

    if (payload.message.length > MAX_SIGNED_MESSAGE_LENGTH) {
      return `Message is too long: ${payload.message.length} characters, maximum ${MAX_SIGNED_MESSAGE_LENGTH}`
    }

    if (typeof payload.address !== 'string' || payload.address.length === 0) {
      return 'address must be a non-empty Core address'
    }

    return null
  }
}
