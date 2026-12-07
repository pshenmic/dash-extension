import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { EventData } from '../../../types/EventData'
import { CoreTransactionSignaturesRepository } from '../../repository/CoreTransactionSignaturesRepository'
import { WalletRepository } from '../../repository/WalletRepository'
import { SignCoreTransactionPayload } from '../../../types/messages/payloads/SignCoreTransactionPayload'
import { SignCoreTransactionResponse } from '../../../types/messages/response/SignCoreTransactionResponse'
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
 * The page asks again to poll for its answer, and the second ask finds the
 * request the first one made. The signed transaction comes back to the page;
 * broadcasting is the website's.
 */
export class SignCoreTransactionHandler implements PublicAPIHandler {
  coreTransactionSignaturesRepository: CoreTransactionSignaturesRepository
  walletRepository: WalletRepository

  constructor (coreTransactionSignaturesRepository: CoreTransactionSignaturesRepository, walletRepository: WalletRepository) {
    this.coreTransactionSignaturesRepository = coreTransactionSignaturesRepository
    this.walletRepository = walletRepository
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<SignCoreTransactionResponse> {
    const payload: SignCoreTransactionPayload = event.payload
    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet loaded in the extension')
    }

    // Stored under the wallet it was asked of: the approval screen reads and
    // answers it under that wallet only.
    const repository = this.coreTransactionSignaturesRepository.forScope({ network: wallet.network, walletId: wallet.walletId })

    const hex = payload.hex.toLowerCase()
    const id = coreTransactionSignatureId(context.origin, hex, payload.attemptId)

    let request = await repository.getById(id)

    if (request == null) {
      if (payload.poll === true) throw new Error(`Transaction signature request ${id} not found`)
      request = await repository.create(id, context.origin, hex)
    }

    return {
      request,
      redirectUrl: `chrome-extension://${chrome.runtime.id}/index.html#/sign-transaction/${request.id}`
    }
  }

  validatePayload (payload: SignCoreTransactionPayload): null | string {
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
