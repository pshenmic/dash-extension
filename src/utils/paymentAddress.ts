import { base58 } from '@scure/base'
import hash from 'hash.js'
import { NetworkType } from '../types/NetworkType'
import { CORE_ADDRESS_VERSIONS } from '../constants'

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
 * Why `address` cannot be paid on `network`, or null when it can: it has to be
 * a Core address of that network. A valid Core address of the other network is
 * refused by name, since it would otherwise be paid on a chain it does not
 * belong to.
 */
export const validatePaymentAddress = (address: string, network: NetworkType): string | null => {
  if (isCoreAddressOf(address, network)) {
    return null
  }

  if (isCoreAddressOf(address, OTHER_NETWORK[network])) {
    return `${address} is a ${OTHER_NETWORK[network]} Core address, but the wallet is on ${network}`
  }

  return `${address} is not a ${network} Core address`
}
