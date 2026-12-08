import { EventData } from '../../../../types/EventData'
import { APIHandler } from '../../APIHandler'
import { WalletRepository } from '../../../repository/WalletRepository'
import { ShieldedTokensRepository } from '../../../repository/ShieldedTokensRepository'
import { IdentitiesRepository } from '../../../repository/IdentitiesRepository'
import { KeypairRepository } from '../../../repository/KeypairRepository'
import { DashPlatformSDK } from 'dash-platform-sdk'
import { OrchardAddressWASM } from 'dash-platform-shielded'
import { ShieldedService } from '../../../services/ShieldedService'
import { SendShieldedTokenTransferPayload } from '../../../../types/messages/payloads/SendShieldedTokenTransferPayload'
import { SendShieldedTokenTransferResponse } from '../../../../types/messages/response/SendShieldedTokenTransferResponse'
import { assertTokenNetwork, resolveTokenPool, resolveTokenSigner, validateTokenSigningPayload } from './shieldedTokenSigning'

// Sends tokens privately inside one token's shielded pool (pool -> pool). Selects and
// witnesses this wallet's notes in that pool, builds the Halo2 proof (slow) and
// broadcasts a token batch transition the signing identity pays the fee for - the
// notes cover the amount alone, since no fee comes out of the token pool.
export class SendShieldedTokenTransferHandler implements APIHandler {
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

  async handle (event: EventData): Promise<SendShieldedTokenTransferResponse> {
    const payload: SendShieldedTokenTransferPayload = event.payload
    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }
    if (wallet.type !== 'seedphrase') {
      throw new Error('Shielded token transfer is only supported for a seedphrase wallet')
    }

    assertTokenNetwork(this.sdk, wallet.network)
    const shielded = this.shielded.forNetwork(wallet.network, true)
    const sdk = shielded.sdk
    const tokens = this.shieldedTokensRepository.forScope({ network: wallet.network, walletId: wallet.walletId })

    const account = payload.account ?? 0
    const amount = BigInt(payload.amount)
    const seed = shielded.deriveSeed(wallet, payload.password)

    const pool = await resolveTokenPool(sdk, payload.tokenId)
    const signer = await resolveTokenSigner(sdk, this.identitiesRepository, this.keypairRepository, wallet, pool, payload)
    const spend = await shielded.prepareTokenSpend(seed, wallet.network, account, amount, payload.tokenId, payload.fromAddresses)

    console.time('[shielded] token transfer: build + prove')
    const stateTransition = await shielded.buildTokenTransfer(pool, signer, { spend, seed, account }, {
      recipient: OrchardAddressWASM.fromBech32m(payload.toShieldedAddress),
      amount,
      memo: payload.memo
    })
    console.timeEnd('[shielded] token transfer: build + prove')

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
      toShieldedAddress: payload.toShieldedAddress
    }
  }

  validatePayload (payload: SendShieldedTokenTransferPayload): string | null {
    const signingError = validateTokenSigningPayload(this.sdk, payload)

    if (signingError != null) {
      return signingError
    }
    if (typeof payload.toShieldedAddress !== 'string' || payload.toShieldedAddress.length === 0) {
      return 'Recipient shielded address must be provided'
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
