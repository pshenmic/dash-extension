import { ScopedPayload } from '../../../utils/validateRepositoryScopePayload'

export interface ImportIdentityPayload extends ScopedPayload {
  identity: string
  privateKeys: string[]
}
