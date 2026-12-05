import { EventData } from '../../../../types/EventData'
import { APIHandler } from '../../APIHandler'
import { WalletRepository } from '../../../repository/WalletRepository'
import { ShieldedTokensRepository } from '../../../repository/ShieldedTokensRepository'
import { IdentitiesRepository } from '../../../repository/IdentitiesRepository'
import { KeypairRepository } from '../../../repository/KeypairRepository'
import { DashPlatformSDK } from 'dash-platform-sdk'
import { ShieldedService } from '../../../services/ShieldedService'
import { UnshieldTokenPayload } from '../../../../types/messages/payloads/UnshieldTokenPayload'
import { UnshieldTokenResponse } from '../../../../types/messages/response/UnshieldTokenResponse'
import { assertTokenNetwork, resolveTokenPool, resolveTokenSigner, validateTokenSigningPayload } from './shieldedTokenSigning'

// Takes tokens back out of their shielded pool into an identity's public token
// balance. Spends this wallet's notes in that pool and credits `recipientId`, which
// defaults to the signing identity, so taking your own tokens back needs no address.
export class UnshieldTokenHandler implements APIHandler {
  walletRepository: WalletRepository
  shieldedTokensRepository: ShieldedTokensRepository
  identitiesRepository: IdentitiesRepository
  keypairRepository: KeypairRepository
  sdk: DashPlatformSDK
  shielded: ShieldedService

  constructor (
    walletRepository: WalletRepository,
    shieldedTokensRepository: ShieldedTokensRepository,
    identitiesRepository: IdentitiesRepository,
    keypairRepository: KeypairRepository,
    sdk: DashPlatformSDK,
    shielded: ShieldedService
  ) {
    this.walletRepository = walletRepository
    this.shieldedTokensRepository = shieldedTokensRepository
    this.identitiesRepository = identitiesRepository
    this.keypairRepository = keypairRepository
    this.sdk = sdk
    this.shielded = shielded
  }

  async handle (event: EventData): Promise<UnshieldTokenResponse> {
    const payload: UnshieldTokenPayload = event.payload
    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }
    if (wallet.type !== 'seedphrase') {
      throw new Error('Unshielding tokens is only supported for a seedphrase wallet')
    }

    assertTokenNetwork(this.sdk, wallet.network)
    const shielded = this.shielded.forNetwork(wallet.network, true)
    const sdk = shielded.sdk
    const tokens = this.shieldedTokensRepository.forScope({ network: wallet.network, walletId: wallet.walletId })

    const account = payload.account ?? 0
    const amount = BigInt(payload.amount)
    const recipientId = payload.recipientId != null && payload.recipientId.length > 0 ? payload.recipientId : payload.identity
    const seed = shielded.deriveSeed(wallet, payload.password)

    const pool = await resolveTokenPool(sdk, payload.tokenId)
    const signer = await resolveTokenSigner(sdk, this.identitiesRepository, this.keypairRepository, wallet, pool, payload)
    const spend = await shielded.prepareTokenSpend(seed, wallet.network, account, amount, payload.tokenId, payload.fromAddresses)

    console.time('[shielded] token unshield: build + prove')
    const stateTransition = await shielded.buildTokenUnshield(pool, signer, { spend, seed, account }, {
      recipientId,
      amount,
      memo: payload.memo
    })
    console.timeEnd('[shielded] token unshield: build + prove')

    console.log('[shielded] broadcasting…')
    assertTokenNetwork(sdk, wallet.network)
    try {
      await sdk.stateTransitions.broadcast(stateTransition)
    } catch (e) {
      throw new Error(
        `Broadcast failed for token operation ${stateTransition.hash(false)}; its outcome may be unknown. ` +
        `Check it before retrying: ${e instanceof Error ? e.message : String(e)}`
      )
    }
    // Not the SDK's wait on its own: a proof it cannot verify would otherwise read
    // as a spend that never happened, and the caller would send another.
    await shielded.confirmSpend(stateTransition, spend.nullifiers, payload.tokenId)

    // Remembered only once it landed, so a failed attempt does not put a token
    // the wallet never touched into its list.
    try {
      await tokens.remember(payload.tokenId)
    } catch (e) {
      // The confirmed transfer must not look failed because local metadata did.
      console.error(`[shielded] Token operation ${stateTransition.hash(false)} confirmed, but token history could not be saved`, e)
    }

    return {
      stHash: stateTransition.hash(false),
      tokenId: payload.tokenId,
      amount: amount.toString(),
      recipientId
    }
  }

  validatePayload (payload: UnshieldTokenPayload): string | null {
    const signingError = validateTokenSigningPayload(this.sdk, payload)

    if (signingError != null) {
      return signingError
    }
    if (payload.recipientId != null && !this.sdk.utils.validateIdentifier(payload.recipientId)) {
      return 'Could not decode recipient identity identifier'
    }
    if (payload.account != null && (!Number.isInteger(payload.account) || payload.account < 0)) {
      return 'Account must be a non-negative integer'
    }
    if (payload.fromAddresses != null) {
      if (!Array.isArray(payload.fromAddresses) || payload.fromAddresses.length === 0) {
        return 'fromAddresses must be a non-empty array of addresses'
      }
      if (!payload.fromAddresses.every(address => typeof address === 'string' && address.length > 0)) {
        return 'fromAddresses must contain only non-empty address strings'
      }
    }

    return this.shielded.validateMemo(payload.memo)
  }
}
