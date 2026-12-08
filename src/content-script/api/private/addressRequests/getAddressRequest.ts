import { DashPlatformSDK } from 'dash-platform-sdk'
import { APIHandler } from '../../APIHandler'
import { EventData } from '../../../../types/EventData'
import { AddressRequestsRepository } from '../../../repository/AddressRequestsRepository'
import { WalletRepository } from '../../../repository/WalletRepository'
import { CoreExplorerService } from '../../../services/CoreExplorerService'
import { CoreUtxosService } from '../../../services/CoreUtxosService'
import { GetAddressRequestPayload } from '../../../../types/messages/payloads/GetAddressRequestPayload'
import { GetAddressRequestResponse } from '../../../../types/messages/response/GetAddressRequestResponse'
import { listAddressCandidates } from './addressCandidates'

// What the approval screen shows: which website is asking, for which kind of
// address, and which of the wallet's own addresses it may be given - with what
// each holds, so the user sees the coins they are about to expose.
export class GetAddressRequestHandler implements APIHandler {
  addressRequestsRepository: AddressRequestsRepository
  walletRepository: WalletRepository
  coreExplorer: CoreExplorerService
  coreUtxos: CoreUtxosService
  sdk: DashPlatformSDK

  constructor (
    addressRequestsRepository: AddressRequestsRepository,
    walletRepository: WalletRepository,
    coreExplorer: CoreExplorerService,
    coreUtxos: CoreUtxosService,
    sdk: DashPlatformSDK
  ) {
    this.addressRequestsRepository = addressRequestsRepository
    this.walletRepository = walletRepository
    this.coreExplorer = coreExplorer
    this.coreUtxos = coreUtxos
    this.sdk = sdk
  }

  async handle (event: EventData): Promise<GetAddressRequestResponse> {
    const payload: GetAddressRequestPayload = event.payload

    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }

    // The record and the candidates the screen shows come from this one wallet.
    const scope = { network: wallet.network, walletId: wallet.walletId }

    const request = await this.addressRequestsRepository.forScope(scope).getById(payload.id)

    if (request == null) {
      throw new Error(`Address request ${payload.id} not found`)
    }

    try {
      const candidates = await listAddressCandidates(
        request.type, this.walletRepository.forScope(scope), this.coreExplorer, this.coreUtxos, this.sdk
      )

      return { request, candidates }
    } catch (e: any) {
      // The screen still has to render: it shows why there is nothing to
      // approve instead of an empty list the user cannot explain.
      return { request: { ...request, error: e.message }, candidates: null }
    }
  }

  validatePayload (payload: GetAddressRequestPayload): null | string {
    if (typeof payload?.id !== 'string' || payload.id.length === 0) {
      return 'ID is required'
    }

    return null
  }
}
