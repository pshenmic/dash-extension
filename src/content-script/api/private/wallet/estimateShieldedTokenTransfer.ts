import { assertTokenNetwork } from './shieldedTokenSigning'
import { EventData } from '../../../../types/EventData'
import { APIHandler } from '../../APIHandler'
import { WalletRepository } from '../../../repository/WalletRepository'
import { DashPlatformSDK } from 'dash-platform-sdk'
import { ShieldedService } from '../../../services/ShieldedService'
import { computeShieldedTokenFee, maxShieldedTokenSpend, selectTokenNotes } from '../../../../utils'
import {
  EstimateShieldedTokenTransferPayload
} from '../../../../types/messages/payloads/EstimateShieldedTokenTransferPayload'
import {
  EstimateShieldedTokenTransferResponse
} from '../../../../types/messages/response/EstimateShieldedTokenTransferResponse'

// What a shielded token transfer will cost, before it is built.
//
// The fee is paid in credits by the identity that signs, never out of the token
// notes, so the whole balance is spendable and the figure here is what that
// identity needs to hold. It follows the note count, and only the wallet's own
// unspent notes in that pool tell it, so this reads them the way the transfer
// does (needs the password) and selects them the same way: an amount estimated
// here is funded when it is sent.
export class EstimateShieldedTokenTransferHandler implements APIHandler {
  walletRepository: WalletRepository
  sdk: DashPlatformSDK
  shielded: ShieldedService

  constructor (walletRepository: WalletRepository, sdk: DashPlatformSDK, shielded: ShieldedService) {
    this.walletRepository = walletRepository
    this.sdk = sdk
    this.shielded = shielded
  }

  async handle (event: EventData): Promise<EstimateShieldedTokenTransferResponse> {
    const payload: EstimateShieldedTokenTransferPayload = event.payload
    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }
    if (wallet.type !== 'seedphrase') {
      throw new Error('A shielded token transfer can only be estimated for a seedphrase wallet')
    }

    assertTokenNetwork(this.sdk, wallet.network)
    const shielded = this.shielded.forNetwork(wallet.network, true)

    const account = payload.account ?? 0
    const seed = shielded.deriveSeed(wallet, payload.password)

    // An empty pool is an answer here: nothing to send, so zero is the most.
    const { unspent: own } = await shielded.unspentNotes(seed, account, payload.tokenId)
    const unspent = payload.fromAddresses != null
      ? shielded.filterNotesByAddress(own, payload.fromAddresses, wallet.network)
      : own

    const balance = unspent.reduce((total, note) => total + note.note.value, 0n)
    const max = maxShieldedTokenSpend(unspent)

    const notesCount = payload.amount == null
      ? max.notesCount
      : selectTokenNotes(unspent, BigInt(payload.amount)).notes.length

    return {
      tokenId: payload.tokenId,
      feeCredits: computeShieldedTokenFee(notesCount).toString(),
      notesCount,
      maxAmount: max.amountCredits.toString(),
      balance: balance.toString()
    }
  }

  validatePayload (payload: EstimateShieldedTokenTransferPayload): string | null {
    if (!this.sdk.utils.validateIdentifier(payload.tokenId)) {
      return 'Could not decode token identifier'
    }
    if (typeof payload.password !== 'string' || payload.password.length === 0) {
      return 'Password must be provided'
    }
    if (payload.amount != null && (typeof payload.amount !== 'string' || !/^\d+$/.test(payload.amount) || BigInt(payload.amount) <= 0n)) {
      return 'Amount must be a positive integer string of token units'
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

    return null
  }
}
