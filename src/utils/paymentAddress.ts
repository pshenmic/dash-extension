import { base58 } from '@scure/base'
import hash from 'hash.js'
import { NetworkType } from '../types/NetworkType'
import { PaymentAddressType } from '../types/PaymentRequest'
import { CORE_ADDRESS_VERSIONS } from '../constants'

export interface PaymentAddress {
  type: PaymentAddressType
  address: string
}

const OTHER_NETWORK: Record<NetworkType, NetworkType> = {
  testnet: 'mainnet',
  mainnet: 'testnet'
}

/**
 * Whether a string is a Core base58check address of `network`: the checksum and
 * the version byte both have to match.
 *
 * Decoded here rather than through `coreAddressToScript`, which answers with a
 * `CoreScriptWASM`: this module is imported by the public payment handler, which
 * runs in the content script, and that scope must load no WebAssembly - it
 * shares a document with the website, which is never `crossOriginIsolated`.
 */
export const isCoreAddressOf = (address: string, network: NetworkType): boolean => {
  let decoded: Uint8Array

  try {
    decoded = base58.decode(address)
  } catch {
    return false
  }

  if (decoded.length !== 25) {
    return false
  }

  const payload = decoded.slice(0, 21)
  const checksum = decoded.slice(21)
  const digest = hash.sha256().update(hash.sha256().update(payload).digest()).digest()

  for (let i = 0; i < 4; i++) {
    if (digest[i] !== checksum[i]) {
      return false
    }
  }

  const versions = CORE_ADDRESS_VERSIONS[network]

  return decoded[0] === versions.pubKeyHash || decoded[0] === versions.scriptHash
}

/**
 * Parses a payment recipient. Only a Core recipient can be paid, so a Core
 * address of `network` is the only thing this accepts, and anything else is
 * refused by name - including a valid Core address of the other network, which
 * would otherwise be paid on a chain it does not belong to.
 *
 * A Platform or Orchard address is refused by the same error as any other
 * string, rather than as a recipient of a kind that is not supported yet:
 * telling those two apart from a mistyped address needs their bech32m parsers,
 * and those are WebAssembly this scope cannot load.
 */
export const parsePaymentAddress = (address: string, network: NetworkType): PaymentAddress => {
  if (isCoreAddressOf(address, network)) {
    return { type: 'core', address }
  }

  if (isCoreAddressOf(address, OTHER_NETWORK[network])) {
    throw new Error(`${address} is a ${OTHER_NETWORK[network]} Core address, but the wallet is on ${network}`)
  }

  throw new Error(`${address} is not a ${network} Core address: payments to a Platform or Orchard address are not supported yet`)
}
