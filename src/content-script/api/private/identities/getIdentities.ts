import { EventData } from '../../../../types/EventData'
import { IdentitiesRepository } from '../../../repository/IdentitiesRepository'
import { APIHandler } from '../../APIHandler'
import { ScopedPayload, validateRepositoryScopePayload } from '../../../../utils/validateRepositoryScopePayload'
import { GetIdentitiesResponse } from '../../../../types/messages/response/GetIdentitiesResponse'

export class GetIdentitiesHandler implements APIHandler {
  identitiesRepository: IdentitiesRepository

  constructor (identitiesRepository: IdentitiesRepository) {
    this.identitiesRepository = identitiesRepository
  }

  async handle (event: EventData): Promise<GetIdentitiesResponse> {
    const { walletId, network }: ScopedPayload = event.payload ?? {}
    const repository = walletId != null && network != null
      ? this.identitiesRepository.forScope({ walletId, network })
      : this.identitiesRepository
    const identities = await repository.getAll()

    return { identities }
  }

  validatePayload (payload: ScopedPayload): null | string {
    return validateRepositoryScopePayload(payload ?? {})
  }
}
