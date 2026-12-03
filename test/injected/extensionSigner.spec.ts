import { ExtensionSigner } from '../../src/injected/ExtensionSigner'
import { PublicAPIClient } from '../../src/types'
import { MessageSignatureStatus } from '../../src/types/enums/MessageSignatureStatus'
import { popupWindow } from '../../src/utils/browser'

jest.mock('../../src/utils/browser', () => ({
  ...jest.requireActual('../../src/utils/browser'),
  popupWindow: jest.fn()
}))

const popupWindowMock = popupWindow as jest.MockedFunction<typeof popupWindow>

// The extension has already broadcast by the time it answers, so the page is
// told what went out rather than handed the pieces to assemble it from.
describe('ExtensionSigner.signAndBroadcast', () => {
  const unsignedBase64 = 'AQAAAA=='
  const signedBase64 = 'AQAAAAICAgI='
  const signedHash = 'ab'.repeat(32)

  let client: any
  let signer: ExtensionSigner

  beforeEach(() => {
    popupWindowMock.mockReturnValue(null)

    client = { connectApp: jest.fn(), requestTransactionApproval: jest.fn() }

    signer = new ExtensionSigner(client)
  })

  const resolveWith = (stateTransition: object): void => {
    client.requestTransactionApproval.mockResolvedValue({
      stateTransition,
      redirectUrl: 'chrome-extension://id/index.html#/approve/x'
    })
  }

  it('reports what the extension signed and broadcast', async () => {
    resolveWith({
      status: 'approved',
      unsignedHash: 'cd'.repeat(32),
      unsigned: unsignedBase64,
      signedHash,
      signed: signedBase64,
      signature: 'ef'.repeat(32),
      signaturePublicKeyId: 1
    })

    const result = await signer.signAndBroadcast(unsignedBase64)

    expect(result).toEqual({ signedHash, signedBase64 })
  })

  it('fails rather than returning an approval it cannot describe', async () => {
    resolveWith({
      status: 'approved',
      unsignedHash: 'cd'.repeat(32),
      unsigned: unsignedBase64,
      signedHash: null,
      signed: null,
      signature: 'ef'.repeat(32),
      signaturePublicKeyId: 1
    })

    await expect(signer.signAndBroadcast(unsignedBase64))
      .rejects.toThrow('did not report what it signed')
  })

  it('takes a transition as hex as well as base64', async () => {
    resolveWith({
      status: 'approved',
      unsignedHash: 'cd'.repeat(32),
      unsigned: unsignedBase64,
      signedHash,
      signed: signedBase64,
      signature: 'ef'.repeat(32),
      signaturePublicKeyId: 1
    })

    await signer.signAndBroadcast('01'.repeat(32))

    expect(client.requestTransactionApproval).toHaveBeenCalledWith(Buffer.from('01'.repeat(32), 'hex').toString('base64'))
  })
})

describe('ExtensionSigner.signMessage', () => {
  const pending = {
    redirectUrl: 'chrome-extension://id/index.html#/sign-message/x',
    request: {
      id: 'x',
      origin: 'https://example.test',
      message: 'Message to sign',
      address: 'yExample',
      status: MessageSignatureStatus.pending,
      signature: null,
      error: null
    }
  }

  const client = new PublicAPIClient()
  const signer = new ExtensionSigner(client)
  const readSignature = jest.spyOn(client, 'requestMessageSignature')

  beforeEach(() => {
    const popup = { closed: false }
    popupWindowMock.mockReturnValue(popup as Window)
    readSignature.mockReset()
    readSignature.mockResolvedValueOnce(pending).mockImplementationOnce(async () => {
      popup.closed = true
      return pending
    })
  })

  it('returns the signature when a stale pending response arrives after the popup closes', async () => {
    readSignature.mockResolvedValueOnce({
      ...pending,
      request: { ...pending.request, status: MessageSignatureStatus.approved, signature: 'c2lnbmVk' }
    })

    await expect(signer.signMessage(pending.request.message, pending.request.address))
      .resolves.toEqual({ signature: 'c2lnbmVk', address: pending.request.address })
  })

  it('rejects a closed popup whose request is still pending', async () => {
    readSignature.mockResolvedValueOnce(pending)

    await expect(signer.signMessage(pending.request.message, pending.request.address))
      .rejects.toThrow('Message signing was rejected')
    expect(readSignature).toHaveBeenCalledTimes(3)
  })
})
