import { AddressRequest, AddressRequestCandidate } from '../../AddressRequest'

export interface GetAddressRequestResponse {
  request: AddressRequest
  /**
   * What the screen offers the user.
   *
   * For `receive` it is the one address to be paid. For `send` it is every
   * address of the wallet holding coins, largest first. Null when they cannot
   * be read at all - then `request.error` says why, and there is nothing to
   * approve.
   */
  candidates: AddressRequestCandidate[] | null
}
