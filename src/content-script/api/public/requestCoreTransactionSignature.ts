import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { EventData } from '../../../types/EventData'
import type { RepositoryScope } from '../../../types/RepositoryScope'
import type { CoreTransactionSignature } from '../../../types/CoreTransactionSignature'
import {
  RequestCoreTransactionSignaturePayload
} from '../../../types/messages/payloads/RequestCoreTransactionSignaturePayload'
import {
  RequestCoreTransactionSignatureResponse
} from '../../../types/messages/response/RequestCoreTransactionSignatureResponse'
import { MAX_SIGNED_CORE_TRANSACTION_HEX } from '../../../constants'

export type CoreTransactionSignatureQueue = (hex: string, origin: string, scope: RepositoryScope) => Promise<CoreTransactionSignature>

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
  queue: CoreTransactionSignatureQueue

  constructor (queue: CoreTransactionSignatureQueue) {
    this.queue = queue
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<RequestCoreTransactionSignatureResponse> {
    const payload: RequestCoreTransactionSignaturePayload = event.payload

    const hex = payload.hex.toLowerCase()
    if (context.scope == null) {
      throw new Error('Request scope is required')
    }

    // Only this operation is forwarded, with origin/scope supplied by PublicAPI.
    const request = await this.queue(hex, context.origin, context.scope)

    return {
      request,
      redirectUrl: `chrome-extension://${chrome.runtime.id}/index.html#/sign-transaction/${request.id}`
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

    return null
  }
}
