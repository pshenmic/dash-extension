import { APIHandler } from '../../APIHandler'
import { EventData } from '../../../../types/EventData'
import { WalletRepository } from '../../../repository/WalletRepository'
import { CoreTransactionSignaturesRepository } from '../../../repository/CoreTransactionSignaturesRepository'
import { CoreSpendService } from '../../../services/CoreSpendService'
import {
  GetCoreTransactionSignaturePayload
} from '../../../../types/messages/payloads/GetCoreTransactionSignaturePayload'
import {
  GetCoreTransactionSignatureResponse
} from '../../../../types/messages/response/GetCoreTransactionSignatureResponse'

/**
 * What the approval screen shows: the request, and what the wallet reads out of
 * the transaction itself - which of its outputs are being spent, where the
 * money goes, and what the fee is.
 *
 * A transaction that cannot be read comes back without a summary, with the
 * reason on the request. That is not an error of this call: the screen has
 * something to tell the user, and the only thing left to do with it is reject.
 */
export class GetCoreTransactionSignatureHandler implements APIHandler {
  coreTransactionSignaturesRepository: CoreTransactionSignaturesRepository
  walletRepository: WalletRepository
  coreSpend: CoreSpendService

  constructor (
    coreTransactionSignaturesRepository: CoreTransactionSignaturesRepository,
    walletRepository: WalletRepository,
    coreSpend: CoreSpendService
  ) {
    this.coreTransactionSignaturesRepository = coreTransactionSignaturesRepository
    this.walletRepository = walletRepository
    this.coreSpend = coreSpend
  }

  async handle (event: EventData): Promise<GetCoreTransactionSignatureResponse> {
    const payload: GetCoreTransactionSignaturePayload = event.payload

    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }

    // Request and xpub come from this one wallet, so a switch while the screen
    // is open cannot summarize another wallet's coins.
    const scope = { network: wallet.network, walletId: wallet.walletId }

    const request = await this.coreTransactionSignaturesRepository.forScope(scope).getById(payload.id)

    if (request == null) {
      throw new Error(`Transaction signature request ${payload.id} not found`)
    }

    const xpub = await this.walletRepository.forScope(scope).getCoreAccountXpub(0)

    if (xpub == null) {
      throw new Error('Core xpub is not initialized. Call INIT_ACCOUNT_XPUBS with the wallet password after unlocking')
    }

    try {
      const { summary } = await this.coreSpend.inspectForeignTransaction(wallet, xpub, request.hex)

      return { request, summary }
    } catch (e: any) {
      return { request: { ...request, error: e.message }, summary: null }
    }
  }

  validatePayload (payload: GetCoreTransactionSignaturePayload): null | string {
    if (typeof payload?.id !== 'string' || payload.id.length === 0) {
      return 'ID is required'
    }

    return null
  }
}
