import type { EventData } from '../../../../types'
import { GetShieldedTokenSyncStatePayload } from '../../../../types/messages/payloads/GetShieldedTokenSyncStatePayload'
import { GetShieldedTokenSyncStateResponse } from '../../../../types/messages/response/GetShieldedTokenSyncStateResponse'
import { validateShieldedTokenAccount } from '../../../../utils'
import { validateRepositoryScopePayload } from '../../../../utils/validateRepositoryScopePayload'
import { ShieldedTokensRepository } from '../../../repository/ShieldedTokensRepository'
import { WalletRepository } from '../../../repository/WalletRepository'
import { APIHandler } from '../../APIHandler'

// Reads the selected wallet's saved tokens without fetching or decrypting notes.
export class GetShieldedTokenSyncStateHandler implements APIHandler {
  walletRepository: WalletRepository
  shieldedTokensRepository: ShieldedTokensRepository

  constructor (walletRepository: WalletRepository, shieldedTokensRepository: ShieldedTokensRepository) {
    this.walletRepository = walletRepository
    this.shieldedTokensRepository = shieldedTokensRepository
  }

  async handle (event: EventData): Promise<GetShieldedTokenSyncStateResponse> {
    const payload: GetShieldedTokenSyncStatePayload = event.payload
    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }
    if (wallet.type !== 'seedphrase') {
      throw new Error('Shielded tokens require a seedphrase wallet')
    }
    if (payload.walletId !== wallet.walletId || payload.network !== wallet.network) {
      throw new Error('Reload tokens in the selected wallet. The wallet or network changed.')
    }

    const tokens = this.shieldedTokensRepository.forScope({ network: wallet.network, walletId: wallet.walletId })

    return await tokens.getSyncState(payload.account ?? 0)
  }

  validatePayload (payload: GetShieldedTokenSyncStatePayload): string | null {
    if (payload?.walletId == null) {
      return 'Wallet ID and network are required'
    }

    return validateShieldedTokenAccount(payload.account) ?? validateRepositoryScopePayload(payload)
  }
}
