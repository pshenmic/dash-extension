import { bytesToHex, hexToBytes, popupWindow, validateHex, wait } from '../utils/browser'
import { MESSAGING_TIMEOUT } from '../constants'
import { StateTransitionStatus } from '../types/enums/StateTransitionStatus'
import { PublicAPIClient } from '../types'
import { base64 } from '@scure/base'
import {
  RequestStateTransitionApprovalResponse
} from '../types/messages/response/RequestStateTransitionApprovalResponse'
import { ConnectAppResponse } from '../types/messages/response/ConnectAppResponse'
import { WalletInfo } from '../types/WalletInfo'
import { SignedStateTransitionData } from '../types/SignedStateTransitionData'
import { AddressRequestType } from '../types/enums/AddressRequestType'
import { SignedCoreTransaction } from '../types/SignedCoreTransaction'
import { MessageSignatureResult } from '../types/MessageSignatureResult'
import { WalletBalance } from '../types/WalletBalance'

export class ExtensionSigner {
  publicAPIClient: PublicAPIClient

  constructor (publicAPIClient: PublicAPIClient) {
    this.publicAPIClient = publicAPIClient
  }

  async connect (): Promise<WalletInfo> {
    const url = window.location.origin

    let response: ConnectAppResponse = await this.publicAPIClient.connectApp(url)

    let popupRef: Window | null = null
    if (response.status === 'pending') {
      popupRef = popupWindow(response.redirectUrl, 'connectApp', window, 430, 600)
    }

    const startTimestamp = new Date()

    while (response.status === StateTransitionStatus.pending) {
      await wait(500)

      if (new Date().getTime() - startTimestamp.getTime() > MESSAGING_TIMEOUT) {
        throw new Error('Failed to receive state transition signing approval due timeout')
      }

      response = await this.publicAPIClient.connectApp(url)

      // Checked after the handler poll so Approve/Reject status transitions
      // resolve through the normal path first.
      if (response.status === StateTransitionStatus.pending && popupRef?.closed === true) {
        throw new Error('App connection was rejected')
      }
    }

    if (response.status === 'error') {
      throw new Error('An error occurred while connecting app')
    }

    if (response.status === 'rejected') {
      throw new Error('App connection was rejected')
    }

    return { currentIdentity: response.currentIdentity, identities: response.identities, addresses: response.addresses }
  }

  /**
   * How much the wallet holds on L1, in duffs. Needs an approved connection:
   * an origin the user has not connected is refused like any other method.
   */
  async getBalance (): Promise<WalletBalance> {
    const { balance, network } = await this.publicAPIClient.getWalletBalance()

    return { balance, network }
  }

  /**
   * Asks the user to sign a message with the key of one of the wallet's Core
   * addresses. Opens the approval popup and polls until they decide, the same
   * way connecting does.
   *
   * The signature is the Dash standard message format - what `signmessage`
   * produces - so `verifymessage` and every library that speaks it check it as
   * is, against the message exactly as it was sent.
   */
  async signMessage (message: string, address: string): Promise<MessageSignatureResult> {
    let response = await this.publicAPIClient.requestMessageSignature(message, address)

    let popupRef: Window | null = null
    if (response.request.status === 'pending') {
      popupRef = popupWindow(response.redirectUrl, 'signMessage', window, 430, 600)
    }

    const startTimestamp = new Date()

    while (response.request.status === 'pending') {
      await wait(500)

      if (new Date().getTime() - startTimestamp.getTime() > MESSAGING_TIMEOUT) {
        throw new Error('Failed to receive message signature due timeout')
      }

      response = await this.publicAPIClient.requestMessageSignature(message, address)

      // A poll started before the popup closed can still report pending after approval.
      if (response.request.status === 'pending' && popupRef?.closed === true) {
        response = await this.publicAPIClient.requestMessageSignature(message, address)
        if (response.request.status === 'pending') {
          throw new Error('Message signing was rejected')
        }
      }
    }

    if (response.request.status === 'rejected') {
      throw new Error('Message signing was rejected')
    }

    if (response.request.status === 'error') {
      throw new Error(response.request.error ?? 'Internal error during signing the message')
    }

    const { signature } = response.request

    if (signature == null) {
      throw new Error('The extension approved the signature but did not report it')
    }

    return { signature, address }
  }

  /**
   * Asks the user to sign a Core (L1) transaction this website built, and hands
   * the signed bytes back. Opens the approval popup and polls until they
   * decide, the same way connecting does.
   *
   * The wallet reads the transaction itself and shows what leaves which of its
   * addresses, where it goes and what the fee is - nothing about it is taken on
   * the website's word. Every input must be an unspent output of this wallet.
   *
   * Nothing is broadcast: the website sends what it gets back.
   */
  async signCoreTransaction (hex: string): Promise<SignedCoreTransaction> {
    const attemptId = bytesToHex(crypto.getRandomValues(new Uint8Array(16)))
    let response = await this.publicAPIClient.requestCoreTransactionSignature(hex, attemptId)

    let popupRef: Window | null = null
    if (response.request.status === 'pending') {
      popupRef = popupWindow(response.redirectUrl, `signCoreTransaction_${response.request.id}`, window, 430, 600)
    }

    const startTimestamp = new Date()

    while (response.request.status === 'pending') {
      await wait(500)

      if (new Date().getTime() - startTimestamp.getTime() > MESSAGING_TIMEOUT) {
        throw new Error('Failed to receive the transaction signature due timeout')
      }

      response = await this.publicAPIClient.requestCoreTransactionSignature(hex, attemptId, true)

      // Checked after the poll so an approval that landed in the same tick
      // resolves through the normal path first.
      if (response.request.status === 'pending' && popupRef?.closed === true) {
        throw new Error('Transaction signing was rejected')
      }
    }

    if (response.request.status === 'rejected') {
      throw new Error('Transaction signing was rejected')
    }

    if (response.request.status === 'error') {
      throw new Error(response.request.error ?? 'Internal error during signing the transaction')
    }

    const { signedHex, txid } = response.request

    if (signedHex == null || txid == null) {
      throw new Error('The extension approved the signature but did not report it')
    }

    return { signedHex, txid }
  }

  /**
   * Asks the user for an address of their wallet. Opens the approval window and
   * polls until they decide, the same way connecting does.
   *
   * `receive` answers with one address to be paid - a refund or a payout
   * target. `send` answers with the addresses whose coins the user agreed to
   * let this website spend, largest balance first as they were offered; the
   * balances themselves stay in the wallet. The website reads the outputs of
   * those addresses from a block explorer, the same way a Bitcoin site works
   * with a PSBT, and either builds a transaction for `signCoreTransaction` or
   * asks the wallet to pay with `requestSendPayment`.
   */
  async requestAddress (type: AddressRequestType): Promise<string[]> {
    let response = await this.publicAPIClient.requestAddress(type)

    let popupRef: Window | null = null
    if (response.request.status === 'pending') {
      popupRef = popupWindow(response.redirectUrl, 'requestAddress', window, 430, 600)
    }

    const startTimestamp = new Date()

    while (response.request.status === 'pending') {
      await wait(500)

      if (new Date().getTime() - startTimestamp.getTime() > MESSAGING_TIMEOUT) {
        throw new Error('Failed to receive an address due timeout')
      }

      response = await this.publicAPIClient.requestAddress(type)

      // Checked after the poll so an approval that landed in the same tick
      // resolves through the normal path first.
      if (response.request.status === 'pending' && popupRef?.closed === true) {
        throw new Error('The address request was rejected')
      }
    }

    if (response.request.status === 'rejected') {
      throw new Error('The address request was rejected')
    }

    if (response.request.status === 'error') {
      throw new Error(response.request.error ?? 'Internal error during the address request')
    }

    const { addresses } = response.request

    if (addresses == null || addresses.length === 0) {
      throw new Error('The extension approved the address request but did not report an address')
    }

    return addresses
  }

  async signAndBroadcast (stateTransition: string): Promise<SignedStateTransitionData> {
    let stateTransitionBase64: string

    if (validateHex(stateTransition.substring(0, 32))) {
      stateTransitionBase64 = base64.encode(hexToBytes(stateTransition))
    } else {
      stateTransitionBase64 = stateTransition
    }

    let response: RequestStateTransitionApprovalResponse = await this.publicAPIClient.requestTransactionApproval(stateTransitionBase64)

    popupWindow(response.redirectUrl, 'approval', window, 430, 600)

    const startTimestamp = new Date()

    while (response.stateTransition.status === StateTransitionStatus.pending) {
      await wait(500)

      if (new Date().getTime() - startTimestamp.getTime() > MESSAGING_TIMEOUT) {
        throw new Error('Failed to receive state transition signing approval due timeout')
      }

      response = await this.publicAPIClient.requestTransactionApproval(stateTransitionBase64)
    }

    if (response.stateTransition.status === StateTransitionStatus.rejected) {
      throw new Error('Transaction signing was rejected')
    }

    if (response.stateTransition.status === StateTransitionStatus.error) {
      throw new Error('Internal error during singing the transaction')
    }

    const { signedHash, signed } = response.stateTransition

    if (signedHash == null || signed == null) {
      throw new Error('The extension approved the transition but did not report what it signed')
    }

    return { signedHash, signedBase64: signed }
  }
}
