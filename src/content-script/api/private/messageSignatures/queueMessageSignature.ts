import type { APIHandler } from '../../APIHandler'
import type { EventData } from '../../../../types/EventData'
import type { RepositoryScope } from '../../../../types/RepositoryScope'
import { MessagingMethods } from '../../../../types/enums/MessagingMethods'
import { MAX_SIGNED_MESSAGE_LENGTH } from '../../../../constants'
import { MessageSignaturesRepository } from '../../../repository/MessageSignaturesRepository'
import { AppConnectRepository } from '../../../repository/AppConnectRepository'
import { authorizeOrigin } from '../../authorizeOrigin'
import { messageSignatureKey } from '../../../../utils/messageSignature'
import type { MessageSignature } from '../../../../types/MessageSignature'

interface QueuePayload { message: string, address: string, origin: string, scope: RepositoryScope }

// Writes a website's request into the queue. Only the extension's backend runs
// this, so every record is written under one lock. The origin and the wallet
// come from the public handler that authorized them, never from the page, and
// the connection is checked again here, where the record is actually made.
export class QueueMessageSignatureHandler implements APIHandler {
  constructor (private readonly repository: MessageSignaturesRepository, private readonly connections: AppConnectRepository) {}

  async handle (event: EventData): Promise<MessageSignature> {
    const { message, address, origin, scope }: QueuePayload = event.payload
    await authorizeOrigin(MessagingMethods.REQUEST_MESSAGE_SIGNATURE, this.connections.forScope(scope), origin)
    const requestKey = messageSignatureKey(origin, message, address, scope)
    return await this.repository.forScope(scope).create(requestKey, origin, message, address)
  }

  validatePayload (payload: QueuePayload): string | null {
    if (typeof payload?.origin !== 'string' || payload.origin.length === 0 ||
        !['testnet', 'mainnet'].includes(payload.scope?.network) ||
        typeof payload.scope?.walletId !== 'string' || payload.scope.walletId.length === 0) {
      return 'Trusted origin and wallet scope are required'
    }
    if (typeof payload.message !== 'string' || payload.message.length === 0 || payload.message.length > MAX_SIGNED_MESSAGE_LENGTH ||
        typeof payload.address !== 'string' || payload.address.length === 0) {
      return 'A message and Core address are required'
    }
    return null
  }
}
