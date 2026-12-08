import { AddressRequest } from '../../AddressRequest'

export interface RequestAddressResponse {
  request: AddressRequest
  // Where the approval screen lives, for the page to open.
  redirectUrl: string
}
