import { MESSAGING_TIMEOUT } from '../constants'
import { EventData } from './EventData'
import { MessagingMethods } from './enums/MessagingMethods'
import { ConnectAppResponse } from './messages/response/ConnectAppResponse'
import { RequestStateTransitionApprovalResponse } from './messages/response/RequestStateTransitionApprovalResponse'
import { CoreBalance } from './CoreBalance'
import { RequestTransferResponse } from './messages/response/RequestTransferResponse'
import { RequestTransferPayload } from './messages/payloads/RequestTransferPayload'
import { GetTransferStatusPayload } from './messages/payloads/GetTransferStatusPayload'
import { CancelTransferRequestPayload } from './messages/payloads/CancelTransferRequestPayload'
import { PaymentRequestView } from './PaymentRequest'
import type { SignCoreTransactionPayload } from './messages/payloads/SignCoreTransactionPayload'
import { SignCoreTransactionResponse } from './messages/response/SignCoreTransactionResponse'
import { SignMessageResponse } from './messages/response/SignMessageResponse'
import { RequestAddressResponse } from './messages/response/RequestAddressResponse'
import { AddressRequestType } from './enums/AddressRequestType'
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

  async getCoreBalance (): Promise<CoreBalance> {
    return await this._rpcCall(MessagingMethods.GET_CORE_BALANCE)
  }

  // A payment the website asked for: queue it, follow it, give up on it. The
  // last two answer to the origin that made the request rather than to a live
  // connection, so a website can see a payment through after the user switches
  // wallet or disconnects it.
  async requestTransfer (address: string, amountDuffs: string, fromAddress?: string): Promise<RequestTransferResponse> {
    const payload: RequestTransferPayload = { address, amountDuffs, fromAddress }

    return await this._rpcCall(MessagingMethods.REQUEST_TRANSFER, payload)
  }

  async getTransferStatus (id: string): Promise<PaymentRequestView> {
    const payload: GetTransferStatusPayload = { id }

    return await this._rpcCall(MessagingMethods.GET_TRANSFER_STATUS, payload)
  }

  async cancelTransferRequest (id: string, reason: CancelTransferRequestPayload['reason']): Promise<PaymentRequestView> {
    const payload: CancelTransferRequestPayload = { id, reason }

    return await this._rpcCall(MessagingMethods.CANCEL_TRANSFER_REQUEST, payload)
  }

  async signCoreTransaction (hex: string, attemptId?: string, poll?: boolean): Promise<SignCoreTransactionResponse> {
    const payload: SignCoreTransactionPayload = { hex, attemptId, poll }
    return await this._rpcCall(MessagingMethods.SIGN_CORE_TRANSACTION, payload)
  }

  async signMessage (message: string, address: string): Promise<SignMessageResponse> {
    return await this._rpcCall(MessagingMethods.SIGN_MESSAGE, { message, address })
  }

  async requestAddress (type: AddressRequestType): Promise<RequestAddressResponse> {
    return await this._rpcCall(MessagingMethods.REQUEST_ADDRESS, { type })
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
