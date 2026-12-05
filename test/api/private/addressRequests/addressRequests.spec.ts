import { installWebLocks } from '../../../helpers/webLocks'
import { GetAddressRequestHandler } from '../../../../src/content-script/api/private/addressRequests/getAddressRequest'
import {
  ApproveAddressRequestHandler
} from '../../../../src/content-script/api/private/addressRequests/approveAddressRequest'
import {
  RejectAddressRequestHandler
} from '../../../../src/content-script/api/private/addressRequests/rejectAddressRequest'
import { AddressRequestsRepository } from '../../../../src/content-script/repository/AddressRequestsRepository'
import { MemoryStorageAdapter } from '../../../../src/content-script/storage/memoryStorageAdapter'
import { AddressRequestType } from '../../../../src/types/enums/AddressRequestType'
import { AddressRequestStatus } from '../../../../src/types/enums/AddressRequestStatus'
import { CoreAddressChain } from '../../../../src/types/enums/CoreAddressChain'
import { deriveCoreAddressesFromXpub } from '../../../../src/utils/coreAddresses'
import { addressRequestKey } from '../../../../src/utils/addressRequest'

jest.mock('../../../../src/utils/coreAddresses', () => ({
  ...jest.requireActual('../../../../src/utils/coreAddresses'),
  deriveCoreAddressesFromXpub: jest.fn()
}))

const deriveMock = deriveCoreAddressesFromXpub as jest.MockedFunction<typeof deriveCoreAddressesFromXpub>

const ORIGIN = 'https://swap.example.com'
const XPUB = 'tpubAccountXpub'
const FRESH = 'yFreshReceiveAddress'

const funded = (address: string, balanceDuffs: bigint, chain: CoreAddressChain, index: number): any =>
  ({ address, balanceDuffs, chain, index })

// The screen decides nothing on its own: what it may offer is computed here,
// and an approval is checked against the same list before a website gets it.
describe('an address a website asked the user for', () => {
  let storage: MemoryStorageAdapter
  let repository: AddressRequestsRepository
  let walletRepository: any
  let coreExplorer: any
  let coreUtxos: any
  let sdk: any
  let get: GetAddressRequestHandler
  let approve: ApproveAddressRequestHandler
  let reject: RejectAddressRequestHandler

  const event = (payload: object): any => ({
    context: 'dash-extension', id: 'id', type: 'request', method: 'TEST', payload
  })

  const queue = async (type: AddressRequestType): Promise<string> => {
    const requestKey = addressRequestKey(ORIGIN, type, { network: 'testnet', walletId: 'wallet1' })

    return (await repository.create(requestKey, ORIGIN, type)).id
  }

  let uninstallLocks: () => void
  beforeAll(() => { uninstallLocks = installWebLocks() })
  afterAll(() => { uninstallLocks() })

  beforeEach(async () => {
    jest.clearAllMocks()

    storage = new MemoryStorageAdapter()

    await storage.set('network', 'testnet')
    await storage.set('currentWalletId', 'wallet1')
    // The in-memory adapter keeps one cache for every instance, so a record
    // left by the previous test would be found by this one.
    await storage.remove('addressRequests_testnet_wallet1')

    repository = new AddressRequestsRepository(storage)

    walletRepository = {
      getCurrent: jest.fn(async () => ({ walletId: 'wallet1', type: 'seedphrase', network: 'testnet' })),
      getCoreAccountXpub: jest.fn(async () => XPUB)
    }

    walletRepository.forScope = jest.fn(() => walletRepository)

    coreExplorer = {
      getXpubSummary: jest.fn(async () => ({ nextUnused: { receiving: 3, change: 1 } }))
    }

    coreUtxos = {
      // As the service returns them: already sorted, change among the rest. The
      // handler must pass that order through rather than make its own.
      fundedAddresses: jest.fn(async () => [
        funded('yRich', 500_000n, CoreAddressChain.receiving, 0),
        funded('yPoor', 10_000n, CoreAddressChain.receiving, 1),
        funded('yChange', 900_000n, CoreAddressChain.change, 0)
      ])
    }

    sdk = {}

    deriveMock.mockReturnValue([
      { address: FRESH, derivationPath: "m/44'/1'/0'/0/3", index: 3, chain: CoreAddressChain.receiving }
    ])

    get = new GetAddressRequestHandler(repository, walletRepository, coreExplorer, coreUtxos, sdk)
    approve = new ApproveAddressRequestHandler(repository, walletRepository, coreExplorer, coreUtxos, sdk)
    reject = new RejectAddressRequestHandler(repository)
  })

  describe('a receive request', () => {
    it('offers the one address that has not been paid to yet', async () => {
      const id = await queue(AddressRequestType.receive)

      const { request, candidates } = await get.handle(event({ id }))

      expect(request.status).toBe(AddressRequestStatus.pending)
      expect(candidates).toEqual([{ address: FRESH, balanceDuffs: '0', chain: CoreAddressChain.receiving }])
      expect(coreUtxos.fundedAddresses).not.toHaveBeenCalled()
    })

    it('grants that address and nothing else', async () => {
      const id = await queue(AddressRequestType.receive)

      const request = await approve.handle(event({ id, addresses: [FRESH] }))

      expect(request.status).toBe(AddressRequestStatus.approved)
      expect(request.addresses).toEqual([FRESH])
    })

    it('refuses to grant more than one address', async () => {
      const id = await queue(AddressRequestType.receive)

      await expect(approve.handle(event({ id, addresses: [FRESH, 'yRich'] })))
        .rejects.toThrow('A receive request grants exactly one address')
    })
  })

  describe('a send request', () => {
    it('offers the addresses holding coins, largest first', async () => {
      const id = await queue(AddressRequestType.send)

      const { candidates } = await get.handle(event({ id }))

      expect(candidates).toEqual([
        { address: 'yRich', balanceDuffs: '500000', chain: CoreAddressChain.receiving },
        { address: 'yPoor', balanceDuffs: '10000', chain: CoreAddressChain.receiving },
        { address: 'yChange', balanceDuffs: '900000', chain: CoreAddressChain.change }
      ])
    })

    // Where a used wallet keeps most of its money, and a website that builds a
    // transaction spending it would read the address off that transaction
    // anyway. The screen says which they are; the user decides.
    it('offers change addresses too, saying which they are', async () => {
      const id = await queue(AddressRequestType.send)

      const { candidates } = await get.handle(event({ id }))
      const change = candidates?.filter(candidate => candidate.chain === CoreAddressChain.change)

      expect(change?.map(candidate => candidate.address)).toEqual(['yChange'])
    })

    it('grants a change address the user picked', async () => {
      const id = await queue(AddressRequestType.send)

      const request = await approve.handle(event({ id, addresses: ['yChange'] }))

      expect(request.status).toBe(AddressRequestStatus.approved)
      expect(request.addresses).toEqual(['yChange'])
    })

    it('grants every address the user picked', async () => {
      const id = await queue(AddressRequestType.send)

      const request = await approve.handle(event({ id, addresses: ['yRich', 'yPoor'] }))

      expect(request.addresses).toEqual(['yRich', 'yPoor'])
    })

    it('refuses an address the wallet does not offer, however the screen asked', async () => {
      const id = await queue(AddressRequestType.send)

      await expect(approve.handle(event({ id, addresses: ['yStranger'] })))
        .rejects.toThrow('Address yStranger is not one this wallet offers for a send request')
    })

    it('leaves nothing pending when the approval is refused', async () => {
      const id = await queue(AddressRequestType.send)

      await expect(approve.handle(event({ id, addresses: ['yEvil'] }))).rejects.toThrow()

      const stored = await repository.getById(id)

      expect(stored?.status).toBe(AddressRequestStatus.error)
      expect(stored?.addresses).toBeNull()
    })
  })

  describe('whatever the kind', () => {
    it('tells the screen why there is nothing to approve', async () => {
      const id = await queue(AddressRequestType.send)

      walletRepository.getCoreAccountXpub.mockResolvedValue(null)

      const { request, candidates } = await get.handle(event({ id }))

      expect(candidates).toBeNull()
      expect(request.error).toContain('Core xpub is not initialized')
    })

    it('answers the website with a rejection rather than silence', async () => {
      const id = await queue(AddressRequestType.send)

      const request = await reject.handle(event({ id }))

      expect(request.status).toBe(AddressRequestStatus.rejected)
      expect(request.addresses).toBeNull()
    })

    it('decides once: a second answer is refused', async () => {
      const id = await queue(AddressRequestType.send)

      await approve.handle(event({ id, addresses: ['yRich'] }))

      await expect(approve.handle(event({ id, addresses: ['yPoor'] })))
        .rejects.toThrow(`Address request ${id} is already approved`)
      await expect(reject.handle(event({ id })))
        .rejects.toThrow(`Address request ${id} is already approved`)
    })

    it('does not answer for a request it has never seen', async () => {
      await expect(get.handle(event({ id: 'nope' }))).rejects.toThrow('Address request nope not found')
    })
  })
  it('pins candidates and persistence when the selection changes during the explorer call', async () => {
    const id = await queue(AddressRequestType.receive)
    coreExplorer.getXpubSummary.mockImplementation(async () => {
      await storage.set('currentWalletId', 'wallet2')
      await storage.set('network', 'mainnet')
      return { nextUnused: { receiving: 3, change: 1 } }
    })
    const result = await approve.handle(event({ id, addresses: [FRESH] }))
    expect(walletRepository.forScope).toHaveBeenCalledWith({ network: 'testnet', walletId: 'wallet1' })
    expect((await repository.forScope({ network: 'testnet', walletId: 'wallet1' }).getById(id))?.addresses).toEqual([FRESH])
    expect(await repository.getById(id)).toBeNull()
    expect(Object.keys(result).sort()).toEqual(['addresses', 'error', 'id', 'origin', 'status', 'type'])
  })

  it('cannot approve an expired request', async () => {
    const id = await queue(AddressRequestType.receive)
    const now = Date.now()
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 2 * 60 * 60 * 1000)
    try {
      await expect(approve.handle(event({ id, addresses: [FRESH] }))).rejects.toThrow('not found')
      expect(coreExplorer.getXpubSummary).not.toHaveBeenCalled()
    } finally { clock.mockRestore() }
  })

  it('keeps a resolved answer for three minutes, then expires it', async () => {
    const id = await queue(AddressRequestType.receive)
    await approve.handle(event({ id, addresses: [FRESH] }))
    const now = Date.now()
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 2 * 60 * 1000)
    try {
      expect((await repository.getById(id))?.addresses).toEqual([FRESH])
      clock.mockReturnValue(now + 4 * 60 * 1000)
      expect(await repository.getById(id)).toBeNull()
    } finally { clock.mockRestore() }
  })

  it('serializes competing approvals and rechecks candidates only once', async () => {
    const id = await queue(AddressRequestType.receive)
    const results = await Promise.allSettled([
      approve.handle(event({ id, addresses: [FRESH] })), approve.handle(event({ id, addresses: [FRESH] }))
    ])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(coreExplorer.getXpubSummary).toHaveBeenCalledTimes(1)
  })

  it('refuses a funded address that disappears after the preview', async () => {
    const id = await queue(AddressRequestType.send)
    await get.handle(event({ id }))
    coreUtxos.fundedAddresses.mockResolvedValueOnce([])
    await expect(approve.handle(event({ id, addresses: ['yRich'] }))).rejects.toThrow('not one this wallet offers')
    expect((await repository.getById(id))?.addresses).toBeNull()
  })

  it('refuses a receive address that is no longer next-unused', async () => {
    const id = await queue(AddressRequestType.receive)
    await get.handle(event({ id }))
    deriveMock.mockReturnValueOnce([{ address: 'newReceiveAddress', index: 4, chain: CoreAddressChain.receiving, derivationPath: 'new' }])
    await expect(approve.handle(event({ id, addresses: [FRESH] }))).rejects.toThrow('not one this wallet offers')
  })

  it('refuses legacy IDs before exposing any candidates', async () => {
    const legacy = addressRequestKey(ORIGIN, AddressRequestType.receive)
    await storage.set('addressRequests_testnet_wallet1', {
      [legacy]: { id: legacy, origin: ORIGIN, type: 'receive', status: 'pending', createdAt: Date.now(), resolvedAt: null }
    })
    await expect(approve.handle(event({ id: legacy, addresses: [FRESH] }))).rejects.toThrow('not found')
    expect(coreExplorer.getXpubSummary).not.toHaveBeenCalled()
  })
  it('refuses all old-window actions after renewal and allows the new instance', async () => {
    const old = await queue(AddressRequestType.receive)
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * 60 * 60 * 1000)
    try {
      const renewed = await queue(AddressRequestType.receive)
      expect(renewed).not.toBe(old)
      await expect(get.handle(event({ id: old }))).rejects.toThrow('not found')
      await expect(approve.handle(event({ id: old, addresses: [FRESH] }))).rejects.toThrow('not found')
      await expect(reject.handle(event({ id: old }))).rejects.toThrow('not found')
      expect((await approve.handle(event({ id: renewed, addresses: [FRESH] }))).status).toBe('approved')
    } finally { clock.mockRestore() }
  })

  it('cannot both approve and reject one instance', async () => {
    const id = await queue(AddressRequestType.receive)
    const results = await Promise.allSettled([
      approve.handle(event({ id, addresses: [FRESH] })), reject.handle(event({ id }))
    ])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect((await repository.getById(id))?.status).toBe('approved')
  })
  it('does not hold the queue lock while reading candidates', async () => {
    let entered: () => void = () => {}
    let release: () => void = () => {}
    const started = new Promise<void>(resolve => { entered = resolve })
    const gate = new Promise<void>(resolve => { release = resolve })
    coreExplorer.getXpubSummary.mockImplementation(async () => { entered(); await gate; return { nextUnused: { receiving: 3, change: 1 } } })
    const id = await queue(AddressRequestType.receive)
    const decision = approve.handle(event({ id, addresses: [FRESH] }))
    await started
    const other = await repository.create('other-key', ORIGIN, AddressRequestType.send)
    expect(other.status).toBe('pending')
    release()
    expect((await decision).status).toBe('approved')
  })
})
