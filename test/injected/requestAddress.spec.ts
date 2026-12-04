import { ExtensionSigner } from '../../src/injected/ExtensionSigner'
import { popupWindow } from '../../src/utils/browser'
import { AddressRequestType } from '../../src/types/enums/AddressRequestType'

jest.mock('../../src/utils/browser', () => ({
  ...jest.requireActual('../../src/utils/browser'),
  popupWindow: jest.fn()
}))

const popupWindowMock = popupWindow as jest.MockedFunction<typeof popupWindow>

// The page waits on the user, and gets an answer either way: the addresses they
// granted, or an error. It never gets a balance.
describe('ExtensionSigner.requestAddress', () => {
  let client: any
  let signer: ExtensionSigner

  const answer = (request: object): any => ({
    request, redirectUrl: 'chrome-extension://id/index.html#/request-address/x'
  })

  beforeEach(() => {
    popupWindowMock.mockReturnValue(null)

    client = { requestAddress: jest.fn() }

    signer = new ExtensionSigner(client)
  })

  it('answers with the addresses the user granted', async () => {
    client.requestAddress.mockResolvedValue(answer({
      status: 'approved', addresses: ['yRich', 'yPoor'], error: null
    }))

    await expect(signer.requestAddress(AddressRequestType.send)).resolves.toEqual(['yRich', 'yPoor'])
    expect(popupWindowMock).not.toHaveBeenCalled()
  })

  it('opens the approval window while the request is pending, and keeps polling', async () => {
    popupWindowMock.mockReturnValue({ closed: false } as any)

    client.requestAddress
      .mockResolvedValueOnce(answer({ status: 'pending', addresses: null, error: null }))
      .mockResolvedValueOnce(answer({ status: 'approved', addresses: ['yFresh'], error: null }))

    await expect(signer.requestAddress(AddressRequestType.receive)).resolves.toEqual(['yFresh'])
    expect(popupWindowMock).toHaveBeenCalledTimes(1)
    expect(client.requestAddress).toHaveBeenCalledTimes(2)
  })

  it('reads a closed window as a refusal', async () => {
    const popup = { closed: false }

    popupWindowMock.mockReturnValue(popup as any)

    client.requestAddress.mockImplementation(async () => {
      popup.closed = true

      return answer({ status: 'pending', addresses: null, error: null })
    })

    await expect(signer.requestAddress(AddressRequestType.send))
      .rejects.toThrow('The address request was rejected')
  })

  it('reports a refusal the user made on the screen', async () => {
    client.requestAddress.mockResolvedValue(answer({ status: 'rejected', addresses: null, error: null }))

    await expect(signer.requestAddress(AddressRequestType.send))
      .rejects.toThrow('The address request was rejected')
  })

  it('passes on what went wrong inside the extension', async () => {
    client.requestAddress.mockResolvedValue(answer({
      status: 'error', addresses: null, error: 'Core xpub is not initialized'
    }))

    await expect(signer.requestAddress(AddressRequestType.receive))
      .rejects.toThrow('Core xpub is not initialized')
  })

  it('does not report an approval that carries no address', async () => {
    client.requestAddress.mockResolvedValue(answer({ status: 'approved', addresses: [], error: null }))

    await expect(signer.requestAddress(AddressRequestType.send))
      .rejects.toThrow('did not report an address')
  })
})
