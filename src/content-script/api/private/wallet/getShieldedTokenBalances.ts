import { validateRepositoryScopePayload } from '../../../../utils/validateRepositoryScopePayload'
import { assertTokenNetwork, resolveTokenPool } from './shieldedTokenSigning'
import { EventData } from '../../../../types/EventData'
import { APIHandler } from '../../APIHandler'
import { WalletRepository } from '../../../repository/WalletRepository'
import { ShieldedTokensRepository } from '../../../repository/ShieldedTokensRepository'
import { DashPlatformSDK } from 'dash-platform-sdk'
import { ShieldedService } from '../../../services/ShieldedService'
import {
  GetShieldedTokenBalancesPayload
} from '../../../../types/messages/payloads/GetShieldedTokenBalancesPayload'
import {
  GetShieldedTokenBalancesResponse
} from '../../../../types/messages/response/GetShieldedTokenBalancesResponse'
import { ShieldedTokenBalance } from '../../../../types/ShieldedTokens'

// What this wallet holds across token pools - the list a screen needs before it
// can offer a token to send.
//
// Nothing on the network lists the pools a wallet has notes in, so without
// `tokenIds` this answers for the tokens the wallet has used itself. A caller
// that knows of others - from an explorer, or because the user pasted one -
// names them and gets those too, and with `remember` keeps them in the list.
//
// One pool is one read of its whole note set, so a long list is a slow call.
export class GetShieldedTokenBalancesHandler implements APIHandler {
  walletRepository: WalletRepository
  shieldedTokensRepository: ShieldedTokensRepository
  sdk: DashPlatformSDK
  shielded: ShieldedService

  constructor (
    walletRepository: WalletRepository,
    shieldedTokensRepository: ShieldedTokensRepository,
    sdk: DashPlatformSDK,
    shielded: ShieldedService
  ) {
    this.walletRepository = walletRepository
    this.shieldedTokensRepository = shieldedTokensRepository
    this.sdk = sdk
    this.shielded = shielded
  }

  async handle (event: EventData): Promise<GetShieldedTokenBalancesResponse> {
    const payload: GetShieldedTokenBalancesPayload = event.payload
    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }
    if (wallet.type !== 'seedphrase') {
      throw new Error('Shielded token balances can only be read from a seedphrase wallet')
    }

    if (payload.walletId != null && (payload.walletId !== wallet.walletId || payload.network !== wallet.network)) {
      throw new Error('Search again in the selected wallet. The wallet or network changed.')
    }

    assertTokenNetwork(this.sdk, wallet.network)
    const shielded = this.shielded.forNetwork(wallet.network, true)

    const account = payload.account ?? 0
    const tokens = this.shieldedTokensRepository.forScope({ network: wallet.network, walletId: wallet.walletId })
    const tokenIds = payload.tokenIds ?? await tokens.getAll()

    if (tokenIds.length === 0) {
      return { balances: [] }
    }

    const seed = shielded.deriveSeed(wallet, payload.password)
    const balances: ShieldedTokenBalance[] = []

    for (const tokenId of tokenIds) {
      // A token is kept only if it exists: an identifier mistyped into a valid
      // one would otherwise stay in the list for good.
      if (payload.remember === true) {
        await resolveTokenPool(shielded.sdk, tokenId)
      }

      const { balance, spendableNotes } = await shielded.tokenPoolBalance(seed, wallet.network, account, tokenId)

      balances.push({ tokenId, balance: balance.toString(), spendableNotes })

      if (payload.remember === true) {
        await tokens.remember(tokenId)
      }
    }

    return { balances }
  }

  validatePayload (payload: GetShieldedTokenBalancesPayload): string | null {
    if (typeof payload?.password !== 'string' || payload.password.length === 0) {
      return 'Password must be provided'
    }
    if (payload.tokenIds != null) {
      if (!Array.isArray(payload.tokenIds)) {
        return 'tokenIds must be an array of token identifiers'
      }
      if (payload.tokenIds.some(tokenId => !this.sdk.utils.validateIdentifier(tokenId))) {
        return 'tokenIds must contain only token identifiers'
      }
    }
    if (payload.remember != null && typeof payload.remember !== 'boolean') {
      return 'remember must be a boolean'
    }
    if (payload.remember === true && (payload.tokenIds == null || payload.tokenIds.length === 0)) {
      return 'remember needs the tokenIds to keep'
    }
    if (payload.account != null && (!Number.isInteger(payload.account) || payload.account < 0)) {
      return 'Account must be a non-negative integer'
    }

    return validateRepositoryScopePayload(payload)
  }
}
