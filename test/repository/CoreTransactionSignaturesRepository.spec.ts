import { MAX_STORED_CORE_TRANSACTION_SIGNATURES, STATE_TRANSITION_RESOLVED_TTL_MS } from '../../src/constants'
import { CoreTransactionSignatureStatus as Status } from '../../src/types/enums/CoreTransactionSignatureStatus'
import { CoreTransactionSignaturesRepository } from '../../src/content-script/repository/CoreTransactionSignaturesRepository'
import { installWebLocks } from '../helpers/webLocks'

// Concurrency and expiry of the queue a website's requests are kept in: these
// cases reproduce lost updates and reuse of a stale request id.
describe('CoreTransactionSignaturesRepository', () => {
  const key = 'coreTransactionSignatures_testnet_wallet'
  let values: Record<string, any>
  let repository: CoreTransactionSignaturesRepository
  let failWrite: boolean
  let pause: (() => Promise<void>) | undefined
  let uninstall: () => void

  const queue = async (requestKey: string): Promise<any> => await repository.create(requestKey, 'https://app.example', '0100')
  const approve = async (id: string): Promise<any> => await repository.approve(id, '0200', 'a'.repeat(64))
  const reject = async (id: string): Promise<any> => await repository.resolve(id, Status.rejected)

  // Pause one actual storage read after its snapshot was taken. A competing
  // operation gets a chance to run before release, reproducing the old race.
  const race = async (first: () => Promise<any>, second: () => Promise<any>): Promise<any[]> => {
    let entered: () => void = () => {}
    let release: () => void = () => {}
    const started = new Promise<void>(resolve => { entered = resolve })
    const gate = new Promise<void>(resolve => { release = resolve })
    pause = async () => { entered(); await gate }
    const a = first()
    await started
    const b = second()
    await new Promise(resolve => setImmediate(resolve))
    release()
    return await Promise.all([a, b])
  }

  beforeEach(() => {
    uninstall = installWebLocks()
    failWrite = false
    values = { network: 'testnet', currentWalletId: 'wallet', [key]: {} }
    repository = new CoreTransactionSignaturesRepository({
      getAll: async () => structuredClone(values),
      get: async name => {
        const snapshot = structuredClone(values[name] ?? null)
        if (name === key && pause != null) {
          const wait = pause
          pause = undefined
          await wait()
        }
        return snapshot
      },
      set: async (name, value) => {
        if (failWrite) { throw new Error('Storage unavailable') }
        values[name] = structuredClone(value)
      },
      remove: async name => { Reflect.deleteProperty(values, name) }
    })
  })
  afterEach(() => { uninstall(); jest.restoreAllMocks() })

  it('preserves both concurrently created requests', async () => {
    const [a, b] = await race(async () => await queue('a'), async () => await queue('b'))
    expect(Object.keys(values[key])).toHaveLength(2)
    expect((await repository.getById(a.id))?.id).toBe(a.id)
    expect((await repository.getById(b.id))?.id).toBe(b.id)
  })

  it('creates only one instance for concurrent identical polling', async () => {
    const [a, b] = await race(async () => await queue('same'), async () => await queue('same'))
    expect(a.id).toBe(b.id)
    expect(Object.keys(values[key])).toHaveLength(1)
  })

  it('preserves mutations of different instances', async () => {
    const a = await queue('a')
    const b = await queue('b')
    await race(async () => await approve(a.id), async () => await reject(b.id))
    expect((await repository.getById(a.id))?.status).toBe(Status.approved)
    expect((await repository.getById(b.id))?.status).toBe(Status.rejected)
  })

  it.each(['approve', 'reject'])('does not lose create versus %s', async decision => {
    const existing = await queue('existing')
    const [created] = await race(async () => await queue('new'), async () => await (decision === 'approve' ? approve(existing.id) : reject(existing.id)))
    expect((await repository.getById(created.id))?.id).toBe(created.id)
    expect((await repository.getById(existing.id))?.status).toBe(decision === 'approve' ? Status.approved : Status.rejected)
  })

  it('prunes without overwriting a concurrent valid approval', async () => {
    const expired = await queue('expired')
    const valid = await queue('valid')
    values[key][expired.id].createdAt -= 2 * 60 * 60 * 1000
    const [created] = await race(async () => await queue('new'), async () => await approve(valid.id))
    expect(values[key][expired.id]).toBeUndefined()
    expect((await repository.getById(valid.id))?.status).toBe(Status.approved)
    expect((await repository.getById(created.id))?.status).toBe(Status.pending)
  })

  it('keeps polling and resolved caching, but never reuses an expired instance ID', async () => {
    const a = await queue('same')
    expect((await queue('same')).id).toBe(a.id)
    await approve(a.id)
    expect((await queue('same')).status).toBe(Status.approved)
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + STATE_TRANSITION_RESOLVED_TTL_MS + 1)
    const b = await queue('same')
    expect(b.id).not.toBe(a.id)
    expect(b.status).toBe(Status.pending)
    expect(await repository.getById(a.id)).toBeNull()
    await expect(approve(a.id)).rejects.toThrow('not found')
    await expect(reject(a.id)).rejects.toThrow('not found')
    expect((await approve(b.id)).status).toBe(Status.approved)
    clock.mockRestore()
  })

  it('enforces expiry even before pruning', async () => {
    const a = await queue('a')
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * 60 * 60 * 1000)
    expect(values[key][a.id]).toBeDefined()
    expect(await repository.getById(a.id)).toBeNull()
    await expect(approve(a.id)).rejects.toThrow('expired')
    await expect(reject(a.id)).rejects.toThrow('expired')
  })

  it('does not report successful persistence on storage failure', async () => {
    failWrite = true
    await expect(queue('a')).rejects.toThrow('Storage unavailable')
    expect(values[key]).toEqual({})
    failWrite = false
    const a = await queue('a')
    failWrite = true
    await expect(approve(a.id)).rejects.toThrow('Storage unavailable')
    expect(values[key][a.id].status).toBe(Status.pending)
  })

  it('isolates scopes and origin-specific lookup keys', async () => {
    const a = await queue('origin-a')
    const b = await queue('origin-b')
    const other = repository.forScope({ network: 'mainnet', walletId: 'other' })
    expect(await other.getById(a.id)).toBeNull()
    expect(a.id).not.toBe(b.id)
  })
  it('bounds new instances while still allowing polling of a full queue', async () => {
    const requests = await Promise.all(Array.from({ length: MAX_STORED_CORE_TRANSACTION_SIGNATURES }, async (_, index) => await queue(`full-${index}`)))
    await expect(queue('overflow')).rejects.toThrow('Too many')
    expect(Object.keys(values[key])).toHaveLength(MAX_STORED_CORE_TRANSACTION_SIGNATURES)
    expect((await queue('full-0')).id).toBe(requests[0].id)
  })
})
