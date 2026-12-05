import { DashPlatformSDK } from 'dash-platform-sdk'
import { DashPlatformShielded } from 'dash-platform-shielded'
import { PrivateKey } from 'dash-core-sdk'
import { isCoreAddressOf, parsePaymentAddress } from '../../src/utils/paymentAddress'

describe('parsePaymentAddress', () => {
  // Only the test derives real Platform and Orchard addresses. The parser
  // itself reads neither: it runs in the content script, which must load no
  // WebAssembly, so a Core base58check address is all it can check.
  const sdk = new DashPlatformSDK({ network: 'testnet', shielded: new DashPlatformShielded() })
  const seed = new Uint8Array(64).fill(7)

  const coreTestnet = 'yVUKAMNURsDaGB4GFZgJUmYBoBJTW32stY'
  const coreMainnet = PrivateKey.fromBytes(new Uint8Array(32).fill(7), 'mainnet').getAddress()

  let platformTestnet: string
  let orchardTestnet: string

  beforeAll(async () => {
    platformTestnet = (await sdk.keyPair.derivePlatformAddress(seed, 'testnet', 0, 0)).toBech32m('testnet')
    orchardTestnet = sdk.keyPair.deriveShieldedAddress(seed, 'testnet', 0, 0).toBech32m('testnet')
  })

  it('takes a Core address of the wallet network', () => {
    expect(parsePaymentAddress(coreTestnet, 'testnet')).toEqual({ type: 'core', address: coreTestnet })
    expect(parsePaymentAddress(coreMainnet, 'mainnet')).toEqual({ type: 'core', address: coreMainnet })
  })

  it('refuses a Core address of the other network, naming it', () => {
    expect(() => parsePaymentAddress(coreMainnet, 'testnet'))
      .toThrow(`${coreMainnet} is a mainnet Core address, but the wallet is on testnet`)
    expect(() => parsePaymentAddress(coreTestnet, 'mainnet'))
      .toThrow(`${coreTestnet} is a testnet Core address, but the wallet is on mainnet`)
  })

  it('refuses a Core address whose checksum does not match', () => {
    const broken = coreTestnet.slice(0, -1) + (coreTestnet.endsWith('Y') ? 'Z' : 'Y')

    expect(() => parsePaymentAddress(broken, 'testnet')).toThrow(`${broken} is not a testnet Core address`)
  })

  // The one error the public scope can give for a recipient it cannot read: a
  // real address of another layer and a mistyped string are refused alike,
  // because telling them apart needs those layers' bech32m parsers.
  it('refuses a Platform or an Orchard address as a recipient that cannot be paid', () => {
    for (const address of [platformTestnet, orchardTestnet]) {
      expect(() => parsePaymentAddress(address, 'testnet'))
        .toThrow(`${address} is not a testnet Core address: payments to a Platform or Orchard address are not supported yet`)
    }
  })

  it('refuses an identity identifier, a shielded-looking prefix and anything padded with whitespace', () => {
    expect(() => parsePaymentAddress('HT3pUBM1Uv2mKgdPEN1gxa7A4PdsvNY89aJbdSKQb5wR', 'testnet')).toThrow('is not a testnet Core address')
    expect(() => parsePaymentAddress('tdash1zqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq', 'testnet')).toThrow('is not a testnet Core address')
    expect(() => parsePaymentAddress(` ${coreTestnet}`, 'testnet')).toThrow('is not a testnet Core address')
    expect(() => parsePaymentAddress('', 'testnet')).toThrow('is not a testnet Core address')
  })
})

describe('isCoreAddressOf', () => {
  const coreTestnet = 'yVUKAMNURsDaGB4GFZgJUmYBoBJTW32stY'

  it('accepts both address versions of the network', () => {
    expect(isCoreAddressOf(coreTestnet, 'testnet')).toBe(true)
    expect(isCoreAddressOf('8f4crgYfsFrfFZzRsDBwfrfavQKu58svt9', 'testnet')).toBe(true)
  })

  it('answers no for the other network and for anything malformed', () => {
    expect(isCoreAddressOf(coreTestnet, 'mainnet')).toBe(false)
    expect(isCoreAddressOf(coreTestnet.slice(0, -1), 'testnet')).toBe(false)
    expect(isCoreAddressOf('not base58 at all', 'testnet')).toBe(false)
    expect(isCoreAddressOf('', 'testnet')).toBe(false)
  })
})
