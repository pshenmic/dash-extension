import { ADDRESS_REQUEST_PENDING_TTL_MS, ADDRESS_REQUEST_RESOLVED_TTL_MS } from '../../src/constants'
import { AddressRequestStatus as Status } from '../../src/types/enums/AddressRequestStatus'
import { AddressRequestType } from '../../src/types/enums/AddressRequestType'
import { AddressRequestsRepository } from '../../src/content-script/repository/AddressRequestsRepository'

// Where a website's request is kept: one key per request, so the website's
// side creating one and the backend answering another never write over each
// other.
describe('AddressRequestsRepository', () => {
  const ORIGIN = 'https://app.example'
  let values: Record<string, any>
  let repository: AddressRequestsRepository
  let failWrite: boolean
  let pause: (() => Promise<void>) | undefined

  const key = (id: string): string => `addressRequest_testnet_wallet_${id}`
  const approve = async (id: string): Promise<any> => await repository.approve(id, ['yGranted'])

  beforeEach(() => {
    failWrite = false
    pause = undefined
    values = { network: 'testnet', currentWalletId: 'wallet' }
    repository = new AddressRequestsRepository({
      getAll: async () => structuredClone(values),
      get: async name => {
        const snapshot = structuredClone(values[name] ?? null)

        // Holds one read of a request after its snapshot was taken, so another
        // write gets in between, which is how a shared object lost updates.
        if (name.startsWith('addressRequest_') && pause != null) {
          const wait = pause
          pause = undefined
          await wait()
        }

        return snapshot
      },
      set: async (name, value) => {
        if (failWrite) {
          throw new Error('Storage unavailable')
        }

        values[name] = structuredClone(value)
      },
      remove: async name => { Reflect.deleteProperty(values, name) }
    })
  })

  afterEach(() => { jest.restoreAllMocks() })

  it('keeps each request under a key of its own, in the wallet it was asked of', async () => {
    await repository.create('a', ORIGIN, AddressRequestType.receive)
    await repository.create('b', ORIGIN, AddressRequestType.send)

    expect(values[key('a')].type).toBe('receive')
    expect(values[key('b')].type).toBe('send')
    expect(await repository.forScope({ network: 'mainnet', walletId: 'other' }).getById('a')).toBeNull()
  })

  it('does not lose a new request to an answer written at the same time', async () => {
    await repository.create('answered', ORIGIN, AddressRequestType.receive)

    let entered: () => void = () => {}
    let release: () => void = () => {}
    const started = new Promise<void>(resolve => { entered = resolve })
    const gate = new Promise<void>(resolve => { release = resolve })
    pause = async () => { entered(); await gate }

    const answering = approve('answered')
    await started
    await repository.create('new', ORIGIN, AddressRequestType.send)
    release()
    await answering

    expect((await repository.getById('answered'))?.status).toBe(Status.approved)
    expect((await repository.getById('new'))?.status).toBe(Status.pending)
  })

  it('answers a request once', async () => {
    await repository.create('a', ORIGIN, AddressRequestType.receive)
    await approve('a')

    await expect(repository.resolve('a', Status.rejected)).rejects.toThrow('is already approved')
    expect((await repository.getById('a'))?.addresses).toEqual(['yGranted'])
  })

  it('treats an expired request as gone, so it cannot be answered', async () => {
    await repository.create('a', ORIGIN, AddressRequestType.receive)
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + ADDRESS_REQUEST_PENDING_TTL_MS + 1)

    expect(await repository.getById('a')).toBeNull()
    await expect(approve('a')).rejects.toThrow('not found')
    await expect(repository.resolve('a', Status.rejected)).rejects.toThrow('not found')
  })

  it('starts over once an answered request has expired', async () => {
    await repository.create('a', ORIGIN, AddressRequestType.receive)
    await approve('a')
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + ADDRESS_REQUEST_RESOLVED_TTL_MS + 1)

    expect(await repository.getById('a')).toBeNull()
    expect((await repository.create('a', ORIGIN, AddressRequestType.receive)).status).toBe(Status.pending)
  })

  it('does not report a write that failed', async () => {
    failWrite = true
    await expect(repository.create('a', ORIGIN, AddressRequestType.receive)).rejects.toThrow('Storage unavailable')
    expect(values[key('a')]).toBeUndefined()

    failWrite = false
    await repository.create('a', ORIGIN, AddressRequestType.receive)
    failWrite = true
    await expect(approve('a')).rejects.toThrow('Storage unavailable')
    expect(values[key('a')].status).toBe(Status.pending)
  })
})
