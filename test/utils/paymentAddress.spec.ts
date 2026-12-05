import { PrivateKey } from 'dash-core-sdk'
import { isCoreAddressOf, validatePaymentAddress } from '../../src/utils/paymentAddress'

describe('validatePaymentAddress', () => {
  const coreTestnet = 'yVUKAMNURsDaGB4GFZgJUmYBoBJTW32stY'
  const coreMainnet = PrivateKey.fromBytes(new Uint8Array(32).fill(7), 'mainnet').getAddress()

  it('takes a Core address of the wallet network', () => {
    expect(validatePaymentAddress(coreTestnet, 'testnet')).toBeNull()
    expect(validatePaymentAddress(coreMainnet, 'mainnet')).toBeNull()
  })

  it('refuses a Core address of the other network, naming it', () => {
    expect(validatePaymentAddress(coreMainnet, 'testnet')).toBe(`${coreMainnet} is a mainnet Core address, but the wallet is on testnet`)
    expect(validatePaymentAddress(coreTestnet, 'mainnet')).toBe(`${coreTestnet} is a testnet Core address, but the wallet is on mainnet`)
  })

  it('refuses a Core address whose checksum does not match', () => {
    const broken = coreTestnet.slice(0, -1) + (coreTestnet.endsWith('Y') ? 'Z' : 'Y')

    expect(validatePaymentAddress(broken, 'testnet')).toBe(`${broken} is not a testnet Core address`)
  })

  it('refuses an identity identifier, a bech32m string and anything padded with whitespace', () => {
    expect(validatePaymentAddress('HT3pUBM1Uv2mKgdPEN1gxa7A4PdsvNY89aJbdSKQb5wR', 'testnet')).toMatch('is not a testnet Core address')
    expect(validatePaymentAddress('tdash1zqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq', 'testnet')).toMatch('is not a testnet Core address')
    expect(validatePaymentAddress(` ${coreTestnet}`, 'testnet')).toMatch('is not a testnet Core address')
    expect(validatePaymentAddress('', 'testnet')).toMatch('is not a testnet Core address')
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
