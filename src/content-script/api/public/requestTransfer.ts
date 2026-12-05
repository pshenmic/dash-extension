import { EventData } from '../../../types/EventData'
import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { PaymentRequestsRepository } from '../../repository/PaymentRequestsRepository'
import { WalletRepository } from '../../repository/WalletRepository'
import { RequestTransferPayload } from '../../../types/messages/payloads/RequestTransferPayload'
import { RequestTransferResponse } from '../../../types/messages/response/RequestTransferResponse'
import { PaymentRequest } from '../../../types/PaymentRequest'
import { PaymentRequestStatus } from '../../../types/enums/PaymentRequestStatus'
import { WalletType } from '../../../types/WalletType'
import { isCoreAddressOf, validatePaymentAddress } from '../../../utils/paymentAddress'
import { toPaymentRequestView, validatePaymentAmount } from '../../../utils/paymentRequests'
import { bytesToHex } from '../../../utils/browser'

// A website asks to pay an address. Nothing is paid here: the request is
// written down, bound to the origin that asked and to the wallet and network
// that are current, and the website opens the page where the user decides.
//
// Each call is a payment of its own, with a fresh id. The same address and
// amount asked for twice are two payments, and the user confirms each one.
export class RequestTransferHandler implements PublicAPIHandler {
  paymentRequestsRepository: PaymentRequestsRepository
  walletRepository: WalletRepository

  constructor (paymentRequestsRepository: PaymentRequestsRepository, walletRepository: WalletRepository) {
    this.paymentRequestsRepository = paymentRequestsRepository
    this.walletRepository = walletRepository
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<RequestTransferResponse> {
    const payload: RequestTransferPayload = event.payload
    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet loaded in the extension')
    }

    // Only a seed phrase wallet holds the keys to pay from.
    if (wallet.type !== WalletType.seedphrase) {
      throw new Error('The current wallet cannot make payments: it has no seed phrase')
    }

    // Refused here, before any window opens.
    const addressError = validatePaymentAddress(payload.address, wallet.network)

    if (addressError != null) {
      throw new Error(addressError)
    }

    // Checked here so the website is told at once rather than at the
    // confirmation screen. Whether the address is this wallet's own is checked
    // where its outputs are read.
    if (payload.fromAddress != null && !isCoreAddressOf(payload.fromAddress, wallet.network)) {
      throw new Error(`fromAddress ${payload.fromAddress} is not a Core address`)
    }

    const request: PaymentRequest = {
      id: bytesToHex(crypto.getRandomValues(new Uint8Array(16))),
      origin: context.origin,
      network: wallet.network,
      walletId: wallet.walletId,
      address: payload.address,
      amountDuffs: payload.amountDuffs,
      fromAddress: payload.fromAddress ?? null,
      status: PaymentRequestStatus.pending,
      createdAt: Date.now(),
      feeDuffs: null,
      transaction: null,
      result: null,
      error: null
    }

    await this.paymentRequestsRepository.create(request)

    return {
      ...toPaymentRequestView(request),
      redirectUrl: chrome.runtime.getURL(`index.html#/payment/${request.id}`)
    }
  }

  validatePayload (payload: RequestTransferPayload): null | string {
    if (typeof payload?.address !== 'string' || payload.address.length === 0) {
      return 'address must be a non-empty string'
    }

    if (payload.fromAddress != null && (typeof payload.fromAddress !== 'string' || payload.fromAddress.length === 0)) {
      return 'fromAddress must be a non-empty Core address when provided'
    }

    return validatePaymentAmount(payload.amountDuffs)
  }
}
