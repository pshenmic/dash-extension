import { validateRepositoryScopePayload } from '../../../../utils/validateRepositoryScopePayload'
import { EventData } from '../../../../types/EventData'
import { validateIdentifier } from '../../../../utils'
import { APIHandler } from '../../APIHandler'
import { SwitchIdentityPayload } from '../../../../types/messages/payloads/SwitchIdentityPayload'
import { IdentitiesRepository } from '../../../repository/IdentitiesRepository'
import { VoidResponse } from '../../../../types/messages/response/VoidResponse'
import { WalletRepository } from '../../../repository/WalletRepository'

export class SwitchIdentityHandler implements APIHandler {
  identitiesRepository: IdentitiesRepository
  walletRepository: WalletRepository

  constructor (identitiesRepository: IdentitiesRepository, walletRepository: WalletRepository) {
    this.identitiesRepository = identitiesRepository
    this.walletRepository = walletRepository
  }

  async handle (event: EventData): Promise<VoidResponse> {
    const payload: SwitchIdentityPayload = event.payload

    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('Wallet is not chosen')
    }

    if (payload.walletId != null && (payload.walletId !== wallet.walletId || payload.network !== wallet.network)) {
      throw new Error('The selected wallet or network changed')
    }

    await this.walletRepository.forScope(wallet).switchIdentity(payload.identity)

    return {}
  }

  validatePayload (payload: SwitchIdentityPayload): string | null {
    if (!validateIdentifier(payload.identity)) {
      return `Invalid identity identifier: ${payload.identity}`
    }

    return validateRepositoryScopePayload(payload)
  }
}
