import { APIHandler } from '../../APIHandler'
import { EventData } from '../../../../types/EventData'
import { WalletType } from '../../../../types/WalletType'
import { CoreTransactionSignature } from '../../../../types/CoreTransactionSignature'
import { CoreTransactionSignatureStatus } from '../../../../types/enums/CoreTransactionSignatureStatus'
import {
  ApproveCoreTransactionSignaturePayload
} from '../../../../types/messages/payloads/ApproveCoreTransactionSignaturePayload'
import { CoreTransactionSignaturesRepository } from '../../../repository/CoreTransactionSignaturesRepository'
import { WalletRepository } from '../../../repository/WalletRepository'
import { CoreSpendService } from '../../../services/CoreSpendService'

/**
 * Signs a website's transaction once the user says yes.
 *
 * The bytes signed are the ones the request was stored with, and they are read
 * again here: a transaction is only signed if its inputs are still unspent
 * outputs of this wallet at this moment, which is also what the screen showed.
 * Nothing is broadcast - the signed transaction goes back to the website, and
 * sending it is the website's to do.
 */
export class ApproveCoreTransactionSignatureHandler implements APIHandler {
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

  async handle (event: EventData): Promise<CoreTransactionSignature> {
    const payload: ApproveCoreTransactionSignaturePayload = event.payload

    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }

    // Request, key and stored answer all come from this one wallet, so a switch
    // halfway cannot sign with one wallet and store the result under another.
    const scope = { network: wallet.network, walletId: wallet.walletId }
    const repository = this.coreTransactionSignaturesRepository.forScope(scope)

    return await repository.withLock(payload.id, async () => {
      const request = await repository.getById(payload.id)

      if (request == null) {
        throw new Error(`Transaction signature request ${payload.id} not found`)
      }

      if (request.status !== CoreTransactionSignatureStatus.pending) {
        throw new Error(`Transaction signature request ${payload.id} is already ${request.status}`)
      }

      if (wallet.type !== WalletType.seedphrase) {
        throw new Error('Signing a transaction is only supported for a seedphrase wallet')
      }

      const xpub = await this.walletRepository.forScope(scope).getCoreAccountXpub(0)

      if (xpub == null) {
        throw new Error('Core xpub is not initialized. Call INIT_ACCOUNT_XPUBS with the wallet password after unlocking')
      }

      try {
        const signed = await this.coreSpend.signForeignTransaction(wallet, payload.password, request.hex, xpub)

        return await repository.approve(payload.id, signed.hex, signed.txid)
      } catch (e: any) {
        // The page is waiting on this record; leaving it pending would hold the
        // website until its own timeout with nothing to show the user.
        await repository.resolve(payload.id, CoreTransactionSignatureStatus.error, e.message)

        throw e
      }
    })
  }

  validatePayload (payload: ApproveCoreTransactionSignaturePayload): null | string {
    if (typeof payload?.id !== 'string' || payload.id.length === 0) {
      return 'ID is required'
    }

    if (typeof payload.password !== 'string' || payload.password.length === 0) {
      return 'Password must be provided'
    }

    return null
  }
}
