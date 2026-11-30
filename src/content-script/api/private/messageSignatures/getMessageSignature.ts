import { APIHandler } from '../../APIHandler'
import { EventData } from '../../../../types/EventData'
import { MessageSignature } from '../../../../types/MessageSignature'
import { GetMessageSignaturePayload } from '../../../../types/messages/payloads/GetMessageSignaturePayload'
import { MessageSignaturesRepository } from '../../../repository/MessageSignaturesRepository'

// What the approval screen shows: which website is asking, with which address,
// and the message itself, so the user reads what they are about to sign.
export class GetMessageSignatureHandler implements APIHandler {
  messageSignaturesRepository: MessageSignaturesRepository

  constructor (messageSignaturesRepository: MessageSignaturesRepository) {
    this.messageSignaturesRepository = messageSignaturesRepository
  }

  async handle (event: EventData): Promise<MessageSignature> {
    const payload: GetMessageSignaturePayload = event.payload

    const request = await this.messageSignaturesRepository.getById(payload.id)

    if (request == null) {
      throw new Error(`Signature request ${payload.id} not found`)
    }

    return request
  }

  validatePayload (payload: GetMessageSignaturePayload): null | string {
    if (typeof payload?.id !== 'string' || payload.id.length === 0) {
      return 'ID is required'
    }

    return null
  }
}
