import { APIHandler } from '../../APIHandler'
import { EventData } from '../../../../types/EventData'
import { CoreTransactionSignature } from '../../../../types/CoreTransactionSignature'
import { CoreTransactionSignatureStatus } from '../../../../types/enums/CoreTransactionSignatureStatus'
import {
  RejectCoreTransactionSignaturePayload
} from '../../../../types/messages/payloads/RejectCoreTransactionSignaturePayload'
import { CoreTransactionSignaturesRepository } from '../../../repository/CoreTransactionSignaturesRepository'

// The user said no. The record is resolved rather than removed so the website
// polling for an answer gets one instead of waiting out its own timeout.
export class RejectCoreTransactionSignatureHandler implements APIHandler {
  coreTransactionSignaturesRepository: CoreTransactionSignaturesRepository

  constructor (coreTransactionSignaturesRepository: CoreTransactionSignaturesRepository) {
    this.coreTransactionSignaturesRepository = coreTransactionSignaturesRepository
  }

  async handle (event: EventData): Promise<CoreTransactionSignature> {
    const payload: RejectCoreTransactionSignaturePayload = event.payload

    return await this.coreTransactionSignaturesRepository.withLock(payload.id, async () => {
      const request = await this.coreTransactionSignaturesRepository.getById(payload.id)

      if (request == null) {
        throw new Error(`Transaction signature request ${payload.id} not found`)
      }

      if (request.status !== CoreTransactionSignatureStatus.pending) {
        throw new Error(`Transaction signature request ${payload.id} is already ${request.status}`)
      }

      return await this.coreTransactionSignaturesRepository.resolve(payload.id, CoreTransactionSignatureStatus.rejected)
    })
  }

  validatePayload (payload: RejectCoreTransactionSignaturePayload): null | string {
    if (typeof payload?.id !== 'string' || payload.id.length === 0) {
      return 'ID is required'
    }

    return null
  }
}
