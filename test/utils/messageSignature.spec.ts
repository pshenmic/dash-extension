import { messageSignatureId } from '../../src/utils/messageSignature'

// The id a signature request is stored under. A page polls by asking again, so
// the id has to be the same for the same ask and different for anything else.
describe('the signature request id', () => {
  const origin = 'https://app.example.com'
  const message = 'Sign in to app.example.com, nonce 4f2a'
  const address = 'yTbTaGZGMhyLkHNnLKhNLpBnCHnDwXqdQS'
  const other = 'yfZAr4GgoHfNvBNrGDRbDPjzCVQnGBzHRE'

  it('is the same for a repeat ask, which is how a page polls', () => {
    expect(messageSignatureId(origin, message, address)).toBe(messageSignatureId(origin, message, address))
  })

  it('separates the same message asked of another address', () => {
    expect(messageSignatureId(origin, message, address)).not.toBe(messageSignatureId(origin, message, other))
  })

  it('separates the same message asked by another website', () => {
    expect(messageSignatureId(origin, message, address))
      .not.toBe(messageSignatureId('https://evil.example.com', message, address))
  })

  it('separates another message from the same website', () => {
    expect(messageSignatureId(origin, message, address))
      .not.toBe(messageSignatureId(origin, `${message} and more`, address))
  })
  it('separates field boundaries even when the message or address contains newlines', () => {
    expect(messageSignatureId(origin, 'challenge\nextra', address))
      .not.toBe(messageSignatureId(origin, 'challenge', `extra\n${address}`))
  })
})
