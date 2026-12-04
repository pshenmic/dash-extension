import { MESSAGING_TIMEOUT } from '../constants'
import { EventData } from './EventData'
import { MessagingMethods } from './enums/MessagingMethods'
import { ConnectAppResponse } from './messages/response/ConnectAppResponse'
import { RequestStateTransitionApprovalResponse } from './messages/response/RequestStateTransitionApprovalResponse'
import { RequestAddressResponse } from './messages/response/RequestAddressResponse'
import { AddressRequestType } from './enums/AddressRequestType'
import { RequestCoreTransactionSignatureResponse } from './messages/response/RequestCoreTransactionSignatureResponse'
import type { RequestCoreTransactionSignaturePayload } from './messages/payloads/RequestCoreTransactionSignaturePayload'
import { RequestMessageSignatureResponse } from './messages/response/RequestMessageSignatureResponse'
import { GetWalletBalanceResponse } from './messages/response/GetWalletBalanceResponse'
import { RequestSendPaymentResponse } from './messages/response/RequestSendPaymentResponse'
import { RequestSendPaymentPayload } from './messages/payloads/RequestSendPaymentPayload'
import { GetPaymentStatusPayload } from './messages/payloads/GetPaymentStatusPayload'
import { CancelPaymentRequestPayload } from './messages/payloads/CancelPaymentRequestPayload'
import { PaymentRequestView } from './PaymentRequest'
import { generateRandomHex } from '../utils/random'

export class PublicAPIClient {
  async connectApp (url: string): Promise<ConnectAppResponse> {
    return await this._rpcCall(MessagingMethods.CONNECT_APP,
      {
        url
      })
  }

  async requestTransactionApproval (base64: string): Promise<RequestStateTransitionApprovalResponse> {
    return await this._rpcCall(MessagingMethods.REQUEST_STATE_TRANSITION_APPROVAL,
      {
        base64
      })
  }

  async requestAddress (type: AddressRequestType): Promise<RequestAddressResponse> {
    return await this._rpcCall(MessagingMethods.REQUEST_ADDRESS, { type })
  }

  async requestCoreTransactionSignature (hex: string, attemptId?: string, poll?: boolean): Promise<RequestCoreTransactionSignatureResponse> {
    const payload: RequestCoreTransactionSignaturePayload = { hex, attemptId, poll }
    return await this._rpcCall(MessagingMethods.REQUEST_CORE_TRANSACTION_SIGNATURE, payload)
  }

  async requestMessageSignature (message: string, address: string): Promise<RequestMessageSignatureResponse> {
    return await this._rpcCall(MessagingMethods.REQUEST_MESSAGE_SIGNATURE, { message, address })
  }

  async getWalletBalance (): Promise<GetWalletBalanceResponse> {
    return await this._rpcCall(MessagingMethods.GET_WALLET_BALANCE)
  }

  // A payment the website asked for: queue it, follow it, give up on it. The
  // last two answer to the origin that made the request rather than to a live
  // connection, so a website can see a payment through after the user switches
  // wallet or disconnects it.
  async requestSendPayment (address: string, amountDuffs: string, fromAddress?: string): Promise<RequestSendPaymentResponse> {
    const payload: RequestSendPaymentPayload = { address, amountDuffs, fromAddress }

    return await this._rpcCall(MessagingMethods.REQUEST_SEND_PAYMENT, payload)
  }

  async getPaymentStatus (id: string): Promise<PaymentRequestView> {
    const payload: GetPaymentStatusPayload = { id }

    return await this._rpcCall(MessagingMethods.GET_PAYMENT_STATUS, payload)
  }

  async cancelPaymentRequest (id: string, reason: CancelPaymentRequestPayload['reason']): Promise<PaymentRequestView> {
    const payload: CancelPaymentRequestPayload = { id, reason }

    return await this._rpcCall(MessagingMethods.CANCEL_PAYMENT_REQUEST, payload)
  }

  async _rpcCall<T>(method: string, payload?: object): Promise<T> {
    const id = generateRandomHex(8)

    return await new Promise((resolve, reject) => {
      const rejectWithError = (message: string): void => {
        window.removeEventListener('message', handleMessage)

        reject(message)
      }

      const handleMessage = (event: MessageEvent): void => {
        const data: EventData = event.data

        if (data.type === 'response' && data.id === id) {
          if (data.error != null) {
            return rejectWithError(data.error)
          }

          window.removeEventListener('message', handleMessage)

          resolve(data.payload)
        }
      }

      window.addEventListener('message', handleMessage)

      setTimeout(() => {
        rejectWithError(`Timed out waiting for response of ${method}`)
      }, MESSAGING_TIMEOUT)

      const message: EventData = {
        context: 'dash-extension',
        id,
        method,
        payload,
        type: 'request'
      }

      window.postMessage(message)
    })
  }
}
