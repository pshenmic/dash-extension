import { base64 } from '@scure/base'
import { DashPlatformSDK } from 'dash-platform-sdk'
import { PrivateKey, signMessage } from 'dash-core-sdk'
import { APIHandler } from '../../APIHandler'
import { EventData } from '../../../../types/EventData'
import { WalletType } from '../../../../types/WalletType'
import { Wallet } from '../../../../types/Wallet'
import { MessageSignature } from '../../../../types/MessageSignature'
import { MessageSignatureStatus } from '../../../../types/enums/MessageSignatureStatus'
import {
  ApproveMessageSignaturePayload
} from '../../../../types/messages/payloads/ApproveMessageSignaturePayload'
import { MessageSignaturesRepository } from '../../../repository/MessageSignaturesRepository'
import { WalletRepository } from '../../../repository/WalletRepository'
import { CoreExplorerService } from '../../../services/CoreExplorerService'
import { deriveCoreAddressPrivateKey } from '../../../../utils/coreAddresses'

/**
 * Signs a message a website asked for, once the user says yes on the approval
 * screen.
 *
 * The address comes from the stored request, not from this payload: the website
 * asked for a signature from one address, and a signature from another would
 * answer a question nobody asked.
 */
export class ApproveMessageSignatureHandler implements APIHandler {
  messageSignaturesRepository: MessageSignaturesRepository
  walletRepository: WalletRepository
  sdk: DashPlatformSDK
  coreExplorer: CoreExplorerService

  constructor (
    messageSignaturesRepository: MessageSignaturesRepository,
    walletRepository: WalletRepository,
    sdk: DashPlatformSDK,
    coreExplorer: CoreExplorerService
  ) {
    this.messageSignaturesRepository = messageSignaturesRepository
    this.walletRepository = walletRepository
    this.sdk = sdk
    this.coreExplorer = coreExplorer
  }

  async handle (event: EventData): Promise<MessageSignature> {
    const payload: ApproveMessageSignaturePayload = event.payload

    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }

    // Request, key and stored answer all come from this one wallet, so a switch
    // halfway cannot sign with one wallet and store the result under another.
    const scope = { network: wallet.network, walletId: wallet.walletId }
    const repository = this.messageSignaturesRepository.forScope(scope)

    return await repository.withLock(payload.id, async () => {
      const request = await repository.getById(payload.id)

      if (request == null) {
        throw new Error(`Signature request ${payload.id} not found`)
      }

      if (request.status !== MessageSignatureStatus.pending) {
        throw new Error(`Signature request ${payload.id} is already ${request.status}`)
      }

      try {
        const signature = await this.sign(wallet, payload.password, request.address, request.message, this.walletRepository.forScope(scope))

        return await repository.approve(payload.id, signature)
      } catch (e: any) {
        // The page is waiting on this record; leaving it pending would hold the
        // website until its own timeout with nothing to show the user.
        await repository.resolve(payload.id, MessageSignatureStatus.error, e.message)

        throw e
      }
    })
  }

  /**
   * Signs with the key of one of this wallet's own Core addresses, in the Dash
   * standard message format - the same bytes `signmessage` produces, so
   * `verifymessage` and every library that speaks it verify this signature.
   *
   * The address has to be one the account derives; `deriveCoreAddressPrivateKey`
   * refuses anything else, which is what keeps a website from having the wallet
   * sign as an address it does not hold.
   */
  private async sign (wallet: Wallet, password: string, address: string, message: string, walletRepository: WalletRepository): Promise<string> {
    if (wallet.type !== WalletType.seedphrase) {
      throw new Error('Signing with a Core address is only supported for a seedphrase wallet')
    }

    const account = 0
    const xpub = await walletRepository.getCoreAccountXpub(account)

    if (xpub == null) {
      throw new Error('Core xpub is not initialized. Call INIT_ACCOUNT_XPUBS with the wallet password after unlocking')
    }

    const { nextUnused } = await this.coreExplorer.getXpubSummary(xpub, wallet.network)
    const privateKeyWASM = await deriveCoreAddressPrivateKey(wallet, password, xpub, address, nextUnused, this.sdk, account)

    const privateKey = PrivateKey.fromBytes(privateKeyWASM.bytes(), wallet.network)
    if (privateKey.getAddress() !== address) {
      throw new Error(`Derived key does not match Core address ${address}: the stored xpub and the wallet seed disagree`)
    }

    return base64.encode(signMessage(message, privateKey))
  }

  validatePayload (payload: ApproveMessageSignaturePayload): null | string {
    if (typeof payload?.id !== 'string' || payload.id.length === 0) {
      return 'ID is required'
    }

    if (typeof payload.password !== 'string' || payload.password.length === 0) {
      return 'Password must be provided'
    }

    return null
  }
}
