import { DashPlatformSDK } from 'dash-platform-sdk'
import { APIHandler } from '../../APIHandler'
import { EventData } from '../../../../types/EventData'
import { AddressRequest } from '../../../../types/AddressRequest'
import { AddressRequestStatus } from '../../../../types/enums/AddressRequestStatus'
import { AddressRequestType } from '../../../../types/enums/AddressRequestType'
import {
  ApproveAddressRequestPayload
} from '../../../../types/messages/payloads/ApproveAddressRequestPayload'
import { AddressRequestsRepository } from '../../../repository/AddressRequestsRepository'
import { WalletRepository } from '../../../repository/WalletRepository'
import { CoreExplorerService } from '../../../services/CoreExplorerService'
import { CoreUtxosService } from '../../../services/CoreUtxosService'
import { listAddressCandidates } from './addressCandidates'

/**
 * Grants a website the addresses the user picked.
 *
 * The candidates are read again here, not taken from the screen: an address the
 * wallet would not have offered is refused even if the approval names it. A
 * `receive` request grants exactly one, because that is the one question asked.
 *
 * No password: nothing is signed and no key is derived, the addresses come from
 * the cached xpub.
 */
export class ApproveAddressRequestHandler implements APIHandler {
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

  async handle (event: EventData): Promise<AddressRequest> {
    const payload: ApproveAddressRequestPayload = event.payload

    const wallet = await this.walletRepository.getCurrent()

    if (wallet == null) {
      throw new Error('No wallet is chosen')
    }

    // The record and the candidates it is checked against come from this one
    // wallet, so a switch halfway cannot grant an address of another one.
    const scope = { network: wallet.network, walletId: wallet.walletId }
    const repository = this.addressRequestsRepository.forScope(scope)

    return await repository.withLock(payload.id, async () => {
      const request = await repository.getById(payload.id)

      if (request == null) {
        throw new Error(`Address request ${payload.id} not found`)
      }

      if (request.status !== AddressRequestStatus.pending) {
        throw new Error(`Address request ${payload.id} is already ${request.status}`)
      }

      if (request.type === AddressRequestType.receive && payload.addresses.length !== 1) {
        throw new Error('A receive request grants exactly one address')
      }

      try {
        const candidates = await listAddressCandidates(
          request.type, this.walletRepository.forScope(scope), this.coreExplorer, this.coreUtxos, this.sdk
        )

        const offered = new Set(candidates.map(candidate => candidate.address))

        for (const address of payload.addresses) {
          if (!offered.has(address)) {
            throw new Error(`Address ${address} is not one this wallet offers for a ${request.type} request`)
          }
        }

        return await repository.approve(payload.id, payload.addresses)
      } catch (e: any) {
        // The page is waiting on this record; leaving it pending would hold the
        // website until its own timeout with nothing to show the user.
        await repository.resolve(payload.id, AddressRequestStatus.error, e.message)

        throw e
      }
    })
  }

  validatePayload (payload: ApproveAddressRequestPayload): null | string {
    if (typeof payload?.id !== 'string' || payload.id.length === 0) {
      return 'ID is required'
    }

    if (!Array.isArray(payload.addresses) || payload.addresses.length === 0) {
      return 'addresses must be a non-empty array of Core addresses'
    }

    if (!payload.addresses.every(address => typeof address === 'string' && address.length > 0)) {
      return 'addresses must contain only non-empty address strings'
    }

    if (new Set(payload.addresses).size !== payload.addresses.length) {
      return 'addresses must not repeat'
    }

    return null
  }
}
