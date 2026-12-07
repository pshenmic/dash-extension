import { APIHandler } from '../../APIHandler'
import { EventData } from '../../../../types/EventData'
import { MessageSignature } from '../../../../types/MessageSignature'
import { MessageSignatureStatus } from '../../../../types/enums/MessageSignatureStatus'
import { RejectMessageSignaturePayload } from '../../../../types/messages/payloads/RejectMessageSignaturePayload'
import { MessageSignaturesRepository } from '../../../repository/MessageSignaturesRepository'

// The user said no. The record is resolved rather than removed so the website
// polling for an answer gets one instead of waiting out its own timeout.
export class RejectMessageSignatureHandler implements APIHandler {
  messageSignaturesRepository: MessageSignaturesRepository

  constructor (messageSignaturesRepository: MessageSignaturesRepository) {
    this.messageSignaturesRepository = messageSignaturesRepository
  }

  async handle (event: EventData): Promise<MessageSignature> {
    const payload: RejectMessageSignaturePayload = event.payload

    return await this.messageSignaturesRepository.withLock(payload.id, async () => {
      const request = await this.messageSignaturesRepository.getById(payload.id)

      if (request == null) {
        throw new Error(`Signature request ${payload.id} not found`)
      }

      if (request.status !== MessageSignatureStatus.pending) {
        throw new Error(`Signature request ${payload.id} is already ${request.status}`)
      }

      return await this.messageSignaturesRepository.resolve(payload.id, MessageSignatureStatus.rejected)
    })
  }

  validatePayload (payload: RejectMessageSignaturePayload): null | string {
    if (typeof payload?.id !== 'string' || payload.id.length === 0) {
      return 'ID is required'
    }

    return null
  }
}
