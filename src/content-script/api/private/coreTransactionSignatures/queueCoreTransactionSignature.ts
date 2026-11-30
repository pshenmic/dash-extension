import type { APIHandler } from '../../APIHandler'
import type { EventData } from '../../../../types/EventData'
import type { RepositoryScope } from '../../../../types/RepositoryScope'
import { MessagingMethods } from '../../../../types/enums/MessagingMethods'
import { MAX_SIGNED_CORE_TRANSACTION_HEX } from '../../../../constants'
import { CoreTransactionSignaturesRepository } from '../../../repository/CoreTransactionSignaturesRepository'
import { AppConnectRepository } from '../../../repository/AppConnectRepository'
import { authorizeOrigin } from '../../authorizeOrigin'
import { coreTransactionSignatureKey } from '../../../../utils/coreTransactionSignature'
import type { CoreTransactionSignature } from '../../../../types/CoreTransactionSignature'

interface QueuePayload { hex: string, origin: string, scope: RepositoryScope }

// Writes a website's request into the queue. Only the extension's backend runs
// this, so every record is written under one lock. The origin and the wallet
// come from the public handler that authorized them, never from the page, and
// the connection is checked again here, where the record is actually made.
export class QueueCoreTransactionSignatureHandler implements APIHandler {
  constructor (private readonly repository: CoreTransactionSignaturesRepository, private readonly connections: AppConnectRepository) {}

  async handle (event: EventData): Promise<CoreTransactionSignature> {
    const { hex, origin, scope }: QueuePayload = event.payload
    await authorizeOrigin(MessagingMethods.REQUEST_CORE_TRANSACTION_SIGNATURE, this.connections.forScope(scope), origin)
    const requestKey = coreTransactionSignatureKey(origin, hex, scope)
    return await this.repository.forScope(scope).create(requestKey, origin, hex)
  }

  validatePayload (payload: QueuePayload): string | null {
    if (typeof payload?.origin !== 'string' || payload.origin.length === 0 ||
        !['testnet', 'mainnet'].includes(payload.scope?.network) ||
        typeof payload.scope?.walletId !== 'string' || payload.scope.walletId.length === 0) {
      return 'Trusted origin and wallet scope are required'
    }
    if (typeof payload.hex !== 'string' || payload.hex.length > MAX_SIGNED_CORE_TRANSACTION_HEX || !/^(?:[0-9a-f]{2})+$/i.test(payload.hex)) {
      return 'Invalid transaction hex'
    }
    return null
  }
}
