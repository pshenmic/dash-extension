import { ScopedPayload } from '../../../utils/validateRepositoryScopePayload'

export interface SwitchIdentityPayload extends ScopedPayload {
  identity: string
}
