import { AddressRequestStatus } from './enums/AddressRequestStatus'
import { AddressRequestType } from './enums/AddressRequestType'
import { CoreAddressChain } from './enums/CoreAddressChain'

/**
 * A website's ask for an address of this wallet, and what came of it.
 *
 * The addresses are empty until the user approves: what they picked on the
 * screen is what the website gets, and nothing else about the wallet travels
 * with it.
 */
export interface AddressRequest {
  id: string
  // As the browser reported it for the message, never as the page named itself.
  origin: string
  type: AddressRequestType
  status: AddressRequestStatus
  addresses: string[] | null
  error: string | null
}

/**
 * One address the approval screen may offer, with what it holds.
 *
 * The balance is for the user's eyes, so they can see which coins they are
 * about to expose. It never leaves the extension: only the addresses the user
 * picks are handed to the website. `chain` is there so the screen can say which
 * of them are change, which is most of a used wallet's money.
 */
export interface AddressRequestCandidate {
  address: string
  balanceDuffs: string
  chain: CoreAddressChain
}
