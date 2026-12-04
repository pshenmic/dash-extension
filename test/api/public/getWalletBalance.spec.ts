import { GetWalletBalanceHandler } from '../../../src/content-script/api/public/getWalletBalance'
import { MemoryStorageAdapter } from '../../../src/content-script/storage/memoryStorageAdapter'
import { StorageAdapter } from '../../../src/content-script/storage/storageAdapter'
import { AppConnectStatus } from '../../../src/types/enums/AppConnectStatus'

// What a connected website is handed when it reads the balance. The handler on
// its own: no SDK, no network - the sum arrives from the backend, which is what
// the reader stands for here. Who may ask at all is PublicAPI's authorization,
// covered in appConnectPermissions.spec.
describe('GetWalletBalanceHandler', () => {
  let storage: StorageAdapter
  let readWalletBalance: jest.Mock
  let handler: GetWalletBalanceHandler

  const context: any = {
    origin: 'https://app.example.com',
    appConnect: { id: 'abc123', url: 'https://app.example.com', status: AppConnectStatus.approved, identities: [] }
  }

  const event: any = { id: '1', context: 'dash-extension', method: 'GET_WALLET_BALANCE', type: 'request', payload: {} }

  beforeEach(async () => {
    jest.clearAllMocks()

    storage = new MemoryStorageAdapter()
    await storage.set('network', 'testnet')

    readWalletBalance = jest.fn(async () => ({ balance: '123456789' }))
    handler = new GetWalletBalanceHandler(readWalletBalance as any, storage)
  })

  it('answers with the total and the network it is on', async () => {
    expect(await handler.handle(event, context)).toEqual({ balance: '123456789', network: 'testnet' })
  })

  it('computes nothing itself: the sum is the backend\'s', async () => {
    await handler.handle(event, context)

    expect(readWalletBalance).toHaveBeenCalledTimes(1)
    expect(readWalletBalance).toHaveBeenCalledWith()
  })

  it('carries the total and the network, and nothing else about the wallet', async () => {
    // The private read behind it also knows the transaction count, the used
    // addresses and the explorer's next free index. None of that is a website's.
    readWalletBalance.mockResolvedValue({
      balance: '7',
      received: '100',
      sent: '93',
      txCount: 12,
      usedAddressCount: 4,
      nextUnused: { receiving: 5, change: 2 }
    })

    expect(Object.keys(await handler.handle(event, context)).sort()).toEqual(['balance', 'network'])
  })

  it('lets a backend failure through rather than reporting a zero balance', async () => {
    readWalletBalance.mockRejectedValue(new Error('Core xpub is not initialized'))

    await expect(handler.handle(event, context)).rejects.toThrow('Core xpub is not initialized')
  })

  it('takes no payload', () => {
    expect(handler.validatePayload({})).toBeNull()
  })
})
