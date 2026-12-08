import { EventData } from '../../../../types/EventData'
import { APIHandler } from '../../APIHandler'
import { WalletRepository } from '../../../repository/WalletRepository'
import { ShieldedTokensRepository } from '../../../repository/ShieldedTokensRepository'
import { IdentitiesRepository } from '../../../repository/IdentitiesRepository'
import { KeypairRepository } from '../../../repository/KeypairRepository'
import { DashPlatformSDK } from 'dash-platform-sdk'
import { OrchardAddressWASM } from 'dash-platform-shielded'
import { ShieldedService } from '../../../services/ShieldedService'
import { ShieldTokenPayload } from '../../../../types/messages/payloads/ShieldTokenPayload'
import { ShieldTokenResponse } from '../../../../types/messages/response/ShieldTokenResponse'
import { assertTokenNetwork, resolveTokenPool, resolveTokenSigner, validateTokenSigningPayload } from './shieldedTokenSigning'

// Moves tokens from the signing identity's token balance into that token's shielded
// pool, where they are held as Orchard notes. Builds the Halo2 proof (slow) and
// broadcasts a token batch transition the identity signs and pays the fee for.
// Nothing is spent out of the pool, so there is no nullifier to confirm afterwards.
export class ShieldTokenHandler implements APIHandler {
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

  async handle (event: EventData): Promise<ShieldTokenResponse> {
    const payload: ShieldTokenPayload = event.payload
    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }
    if (wallet.type !== 'seedphrase') {
      throw new Error('Shielding tokens is only supported for a seedphrase wallet')
    }

    assertTokenNetwork(this.sdk, wallet.network)
    const shielded = this.shielded.forNetwork(wallet.network, true)
    const sdk = shielded.sdk
    const tokens = this.shieldedTokensRepository.forScope({ network: wallet.network, walletId: wallet.walletId })

    const account = payload.account ?? 0
    const amount = BigInt(payload.amount)

    const pool = await resolveTokenPool(sdk, payload.tokenId)
    const signer = await resolveTokenSigner(sdk, this.identitiesRepository, this.keypairRepository, wallet, pool, payload)

    // Shielding to this wallet unless an address is named: the common case is the
    // owner putting their own tokens into the pool.
    const seed = shielded.deriveSeed(wallet, payload.password)
    const recipient = payload.toShieldedAddress != null && payload.toShieldedAddress.length > 0
      ? OrchardAddressWASM.fromBech32m(payload.toShieldedAddress)
      : sdk.keyPair.deriveShieldedAddress(seed, wallet.network, account)

    console.time('[shielded] token shield: build + prove')
    const stateTransition = await shielded.buildTokenShield(pool, signer, { recipient, amount, memo: payload.memo })
    console.timeEnd('[shielded] token shield: build + prove')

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
    try {
      await sdk.stateTransitions.waitForStateTransitionResult(stateTransition)
    } catch (e) {
      throw new Error(
        `Token operation ${stateTransition.hash(false)} could not be confirmed. ` +
        `Check its outcome before retrying: ${e instanceof Error ? e.message : String(e)}`
      )
    }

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
      toShieldedAddress: recipient.toBech32m(wallet.network)
    }
  }

  validatePayload (payload: ShieldTokenPayload): string | null {
    const signingError = validateTokenSigningPayload(this.sdk, payload)

    if (signingError != null) {
      return signingError
    }
    if (payload.toShieldedAddress != null && typeof payload.toShieldedAddress !== 'string') {
      return 'toShieldedAddress must be a string'
    }
    if (payload.account != null && (!Number.isInteger(payload.account) || payload.account < 0)) {
      return 'Account must be a non-negative integer'
    }

    return this.shielded.validateMemo(payload.memo)
  }
}
