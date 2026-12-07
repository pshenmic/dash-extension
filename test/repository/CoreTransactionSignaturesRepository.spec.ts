import { STATE_TRANSITION_PENDING_TTL_MS, STATE_TRANSITION_RESOLVED_TTL_MS } from '../../src/constants'
import { CoreTransactionSignatureStatus as Status } from '../../src/types/enums/CoreTransactionSignatureStatus'
import { CoreTransactionSignaturesRepository } from '../../src/content-script/repository/CoreTransactionSignaturesRepository'

// Where a website's request is kept: one key per request, so the website's
// side creating one and the backend answering another never write over each
// other.
describe('CoreTransactionSignaturesRepository', () => {
  const ORIGIN = 'https://app.example'
  let values: Record<string, any>
  let repository: CoreTransactionSignaturesRepository
  let failWrite: boolean
  let pause: (() => Promise<void>) | undefined

  const key = (id: string): string => `coreTransactionSignature_testnet_wallet_${id}`
  const approve = async (id: string): Promise<any> => await repository.approve(id, '0200', 'a'.repeat(64))

  beforeEach(() => {
    failWrite = false
    pause = undefined
    values = { network: 'testnet', currentWalletId: 'wallet' }
    repository = new CoreTransactionSignaturesRepository({
      getAll: async () => structuredClone(values),
      get: async name => {
        const snapshot = structuredClone(values[name] ?? null)

        // Holds one read of a request after its snapshot was taken, so another
        // write gets in between, which is how a shared object lost updates.
        if (name.startsWith('coreTransactionSignature_') && pause != null) {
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
    await repository.create('a', ORIGIN, '0100')
    await repository.create('b', ORIGIN, '0101')

    expect(values[key('a')].hex).toBe('0100')
    expect(values[key('b')].hex).toBe('0101')
    expect(await repository.forScope({ network: 'mainnet', walletId: 'other' }).getById('a')).toBeNull()
  })

  it('does not lose a new request to an answer written at the same time', async () => {
    await repository.create('answered', ORIGIN, '0100')

    let entered: () => void = () => {}
    let release: () => void = () => {}
    const started = new Promise<void>(resolve => { entered = resolve })
    const gate = new Promise<void>(resolve => { release = resolve })
    pause = async () => { entered(); await gate }

    const answering = approve('answered')
    await started
    await repository.create('new', ORIGIN, '0101')
    release()
    await answering

    expect((await repository.getById('answered'))?.status).toBe(Status.approved)
    expect((await repository.getById('new'))?.status).toBe(Status.pending)
  })

  it('answers a request once', async () => {
    await repository.create('a', ORIGIN, '0100')
    await approve('a')

    await expect(repository.resolve('a', Status.rejected)).rejects.toThrow('is already approved')
    expect((await repository.getById('a'))?.signedHex).toBe('0200')
  })

  it('treats an expired request as gone, so it cannot be answered', async () => {
    await repository.create('a', ORIGIN, '0100')
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + STATE_TRANSITION_PENDING_TTL_MS + 1)

    expect(await repository.getById('a')).toBeNull()
    await expect(approve('a')).rejects.toThrow('not found')
    await expect(repository.resolve('a', Status.rejected)).rejects.toThrow('not found')
  })

  it('starts over once an answered request has expired', async () => {
    await repository.create('a', ORIGIN, '0100')
    await approve('a')
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + STATE_TRANSITION_RESOLVED_TTL_MS + 1)

    expect(await repository.getById('a')).toBeNull()
    expect((await repository.create('a', ORIGIN, '0100')).status).toBe(Status.pending)
  })

  it('does not report a write that failed', async () => {
    failWrite = true
    await expect(repository.create('a', ORIGIN, '0100')).rejects.toThrow('Storage unavailable')
    expect(values[key('a')]).toBeUndefined()

    failWrite = false
    await repository.create('a', ORIGIN, '0100')
    failWrite = true
    await expect(approve('a')).rejects.toThrow('Storage unavailable')
    expect(values[key('a')].status).toBe(Status.pending)
  })
})
