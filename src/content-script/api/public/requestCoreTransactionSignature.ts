import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { EventData } from '../../../types/EventData'
import { CoreTransactionSignaturesRepository } from '../../repository/CoreTransactionSignaturesRepository'
import {
  RequestCoreTransactionSignaturePayload
} from '../../../types/messages/payloads/RequestCoreTransactionSignaturePayload'
import {
  RequestCoreTransactionSignatureResponse
} from '../../../types/messages/response/RequestCoreTransactionSignatureResponse'
import { coreTransactionSignatureId } from '../../../utils/coreTransactionSignature'
import { MAX_SIGNED_CORE_TRANSACTION_HEX } from '../../../constants'

/**
 * Queues a transaction a website built for this wallet to sign.
 *
 * Nothing is decoded here: reading a Core transaction needs an SDK this scope
 * must not load, and nothing about the bytes is taken on the website's word in
 * any case. The wallet reads them itself on the approval screen, states what
 * leaves which of its addresses and what the fee is, and signs only after the
 * user agrees to that.
 *
 * The signed transaction comes back to the page; broadcasting is the website's.
 */
export class RequestCoreTransactionSignatureHandler implements PublicAPIHandler {
  coreTransactionSignaturesRepository: CoreTransactionSignaturesRepository

  constructor (coreTransactionSignaturesRepository: CoreTransactionSignaturesRepository) {
    this.coreTransactionSignaturesRepository = coreTransactionSignaturesRepository
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<RequestCoreTransactionSignatureResponse> {
    const payload: RequestCoreTransactionSignaturePayload = event.payload

    const hex = payload.hex.toLowerCase()
    const id = coreTransactionSignatureId(context.origin, hex, payload.attemptId)

    // Polls carry the same attempt ID and keep reading its original decision.
    let request = await this.coreTransactionSignaturesRepository.getById(id)
    if (request == null) {
      if (payload.poll === true) throw new Error(`Transaction signature request ${id} not found`)
      request = await this.coreTransactionSignaturesRepository.create(id, context.origin, hex)
    }

    return {
      request,
      redirectUrl: `chrome-extension://${chrome.runtime.id}/index.html#/sign-transaction/${id}`
    }
  }

  validatePayload (payload: RequestCoreTransactionSignaturePayload): null | string {
    if (typeof payload?.hex !== 'string' || payload.hex.length === 0) {
      return 'hex must be a non-empty string'
    }

    if (payload.hex.length > MAX_SIGNED_CORE_TRANSACTION_HEX) {
      return `Transaction is too large: ${payload.hex.length} hex characters, maximum ${MAX_SIGNED_CORE_TRANSACTION_HEX}`
    }

    // Checked before anything is stored: an odd length or a stray character
    // means these are not transaction bytes at all.
    if (!/^[0-9a-fA-F]+$/.test(payload.hex) || payload.hex.length % 2 !== 0) {
      return 'hex must be an even number of hexadecimal characters'
    }

    if (payload.attemptId !== undefined && (typeof payload.attemptId !== 'string' || !/^[0-9a-f]{32}$/.test(payload.attemptId))) {
      return 'attemptId must be a string of 32 lowercase hexadecimal characters'
    }

    if (payload.poll !== undefined && typeof payload.poll !== 'boolean') {
      return 'poll must be a boolean'
    }

    return null
  }
}
