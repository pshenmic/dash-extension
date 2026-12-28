import { validateRepositoryScopePayload } from '../../../../utils/validateRepositoryScopePayload'
import { fetchShieldedTokenDetails, validateShieldedTokenAccount } from '../../../../utils'
import { promisePool } from '../../../../utils/promisePool'
import { assertTokenNetwork } from './shieldedTokenSigning'
import type { EventData } from '../../../../types'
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
import { ShieldedTokenBalance, ShieldedTokenSnapshot } from '../../../../types/ShieldedTokens'

// Checks one pool per saved token or a caller-provided list of IDs.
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
      throw new Error('Try again in the selected wallet. The wallet or network changed.')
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

    const shouldSaveBalances = payload.remember === true || payload.tokenIds == null
    const snapshots: ShieldedTokenSnapshot[] = []
    const metadata = shouldSaveBalances
      ? await promisePool(tokenIds.map(id => async () => await fetchShieldedTokenDetails(shielded.sdk, id, wallet.network)), 4)
      : []
    if (metadata.some(token => !token.hasShieldedPool)) {
      throw new Error('This token has no shielded pool.')
    }

    for (const [index, tokenId] of tokenIds.entries()) {
      const updatedAt = tokens.nextUpdateTime()
      const { balance, spendableNotes } = await shielded.tokenPoolBalance(seed, wallet.network, account, tokenId)
      balances.push({ tokenId, balance: balance.toString(), spendableNotes })

      if (shouldSaveBalances) {
        const { decimals, localizations } = metadata[index]
        snapshots.push({ identifier: tokenId, balance: balance.toString(), decimals, localizations, updatedAt })
      }
    }

    if (!shouldSaveBalances) return { balances }

    return { balances, snapshots: await tokens.saveBalances(account, snapshots) }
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

    return validateShieldedTokenAccount(payload.account) ?? validateRepositoryScopePayload(payload)
  }
}
