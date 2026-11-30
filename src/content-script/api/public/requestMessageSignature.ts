import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { EventData } from '../../../types/EventData'
import { MessageSignaturesRepository } from '../../repository/MessageSignaturesRepository'
import {
  RequestMessageSignaturePayload
} from '../../../types/messages/payloads/RequestMessageSignaturePayload'
import {
  RequestMessageSignatureResponse
} from '../../../types/messages/response/RequestMessageSignatureResponse'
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
export class RequestMessageSignatureHandler implements PublicAPIHandler {
  messageSignaturesRepository: MessageSignaturesRepository

  constructor (messageSignaturesRepository: MessageSignaturesRepository) {
    this.messageSignaturesRepository = messageSignaturesRepository
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<RequestMessageSignatureResponse> {
    const payload: RequestMessageSignaturePayload = event.payload

    const id = messageSignatureId(context.origin, payload.message, payload.address)

    // Asking again is how a page polls, so an existing request is returned
    // rather than queued a second time.
    const request = await this.messageSignaturesRepository.getById(id) ??
      await this.messageSignaturesRepository.create(id, context.origin, payload.message, payload.address)

    return {
      request,
      redirectUrl: `chrome-extension://${chrome.runtime.id}/index.html#/sign-message/${id}`
    }
  }

  validatePayload (payload: RequestMessageSignaturePayload): null | string {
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
