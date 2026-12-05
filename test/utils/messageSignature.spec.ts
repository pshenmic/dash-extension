import { messageSignatureKey } from '../../src/utils/messageSignature'

// The deterministic lookup key for a signature request. A page polls by asking again, so
// the id has to be the same for the same ask and different for anything else.
describe('the signature request lookup key', () => {
  const origin = 'https://app.example.com'
  const message = 'Sign in to app.example.com, nonce 4f2a'
  const address = 'yTbTaGZGMhyLkHNnLKhNLpBnCHnDwXqdQS'
  const other = 'yfZAr4GgoHfNvBNrGDRbDPjzCVQnGBzHRE'

  it('is the same for a repeat ask, which is how a page polls', () => {
    expect(messageSignatureKey(origin, message, address)).toBe(messageSignatureKey(origin, message, address))
  })

  it('separates the same message asked of another address', () => {
    expect(messageSignatureKey(origin, message, address)).not.toBe(messageSignatureKey(origin, message, other))
  })

  it('separates the same message asked by another website', () => {
    expect(messageSignatureKey(origin, message, address))
      .not.toBe(messageSignatureKey('https://evil.example.com', message, address))
  })

  it('separates another message from the same website', () => {
    expect(messageSignatureKey(origin, message, address))
      .not.toBe(messageSignatureKey(origin, `${message} and more`, address))
  })
  it('separates field boundaries even when the message or address contains newlines', () => {
    expect(messageSignatureKey(origin, 'challenge\nextra', address))
      .not.toBe(messageSignatureKey(origin, 'challenge', `extra\n${address}`))
  })

  it('separates the same request across wallet/network scope', () => {
    expect(messageSignatureKey(origin, message, address, { network: 'testnet', walletId: 'a' }))
      .not.toBe(messageSignatureKey(origin, message, address, { network: 'testnet', walletId: 'b' }))
  })
})
