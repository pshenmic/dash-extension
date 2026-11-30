import { installWebLocks } from '../../../helpers/webLocks'
import { ApproveCoreTransactionSignatureHandler } from '../../../../src/content-script/api/private/coreTransactionSignatures/approveCoreTransactionSignature'
import { GetCoreTransactionSignatureHandler } from '../../../../src/content-script/api/private/coreTransactionSignatures/getCoreTransactionSignature'
import { RejectCoreTransactionSignatureHandler } from '../../../../src/content-script/api/private/coreTransactionSignatures/rejectCoreTransactionSignature'
import { CoreTransactionSignaturesRepository } from '../../../../src/content-script/repository/CoreTransactionSignaturesRepository'
import { MemoryStorageAdapter } from '../../../../src/content-script/storage/memoryStorageAdapter'
import { CoreTransactionSignatureStatus } from '../../../../src/types/enums/CoreTransactionSignatureStatus'
import { coreTransactionSignatureKey } from '../../../../src/utils/coreTransactionSignature'

const ORIGIN = 'https://swap.example.com'
const HEX = '0100000001aa00'
const SIGNED_HEX = '0100000001bb00'
const TXID = 'c'.repeat(64)

// A website hands over a transaction it built; the wallet reads it, shows what
// it spends, signs it and hands the bytes back. It never broadcasts, and it
// never signs what it cannot account for.
describe('signing a website\'s Core transaction', () => {
  let storage: MemoryStorageAdapter
  let repository: CoreTransactionSignaturesRepository
  let walletRepository: any
  let coreSpend: any
  let id: string

  const event = (method: string, payload: any): any =>
    ({ id: '1', context: 'dash-extension', method, type: 'request', payload })

  const summary = {
    sources: [{ txid: 'a'.repeat(64), vout: 0, address: 'yOurs', amountDuffs: '100000' }],
    recipients: [{ address: 'ySwapDeposit', amountDuffs: '90000', ours: false }],
    spentDuffs: '100000',
    sentDuffs: '90000',
    feeDuffs: '10000'
  }

  const approve = async (payload: any = { id, password: 'test' }): Promise<any> =>
    await new ApproveCoreTransactionSignatureHandler(repository, walletRepository, coreSpend)
      .handle(event('APPROVE_CORE_TRANSACTION_SIGNATURE', payload))

  const read = async (payload: any = { id }): Promise<any> =>
    await new GetCoreTransactionSignatureHandler(repository, walletRepository, coreSpend)
      .handle(event('GET_CORE_TRANSACTION_SIGNATURE', payload))

  let uninstallLocks: () => void
  beforeAll(() => { uninstallLocks = installWebLocks() })
  afterAll(() => { uninstallLocks() })

  beforeEach(async () => {
    jest.clearAllMocks()

    storage = new MemoryStorageAdapter()
    await storage.set('network', 'testnet')
    await storage.set('currentWalletId', 'wallet1')
    // One module-level cache is shared by every MemoryStorageAdapter.
    await storage.set('coreTransactionSignatures_testnet_wallet1', {})

    repository = new CoreTransactionSignaturesRepository(storage)
    const requestKey = coreTransactionSignatureKey(ORIGIN, HEX, { network: 'testnet', walletId: 'wallet1' })
    id = (await repository.create(requestKey, ORIGIN, HEX)).id

    walletRepository = {
      getCurrent: jest.fn(async () => ({ walletId: 'wallet1', type: 'seedphrase', network: 'testnet' })),
      getCoreAccountXpub: jest.fn(async () => 'tpubAccountXpub')
    }
    walletRepository.forScope = jest.fn(() => walletRepository)
    coreSpend = {
      inspectForeignTransaction: jest.fn(async () => ({ summary })),
      signForeignTransaction: jest.fn(async () => ({ hex: SIGNED_HEX, txid: TXID }))
    }
  })

  describe('what the screen reads', () => {
    it('shows what the wallet made of the bytes, not what the website says', async () => {
      const response = await read()

      expect(coreSpend.inspectForeignTransaction)
        .toHaveBeenCalledWith(expect.anything(), 'tpubAccountXpub', HEX)
      expect(response.summary).toEqual(summary)
      expect(response.request.hex).toBe(HEX)
    })

    it('says why a transaction cannot be read instead of failing the screen', async () => {
      coreSpend.inspectForeignTransaction.mockRejectedValue(
        new Error('Input aa:0 is not an unspent output of this wallet'))

      const response = await read()

      expect(response.summary).toBeNull()
      expect(response.request.error).toMatch(/not an unspent output/)
      // Still pending: there is nothing to sign, and rejecting is the user's.
      expect(response.request.status).toBe(CoreTransactionSignatureStatus.pending)
    })

    it('refuses an unknown request', async () => {
      await expect(read({ id: 'f'.repeat(64) })).rejects.toThrow('not found')
    })
  })

  describe('approving it', () => {
    it('signs the stored bytes and keeps the signed ones', async () => {
      const request = await approve()

      expect(coreSpend.signForeignTransaction)
        .toHaveBeenCalledWith(expect.anything(), 'test', HEX, 'tpubAccountXpub')
      expect(request.status).toBe(CoreTransactionSignatureStatus.approved)
      expect(request.signedHex).toBe(SIGNED_HEX)
      expect(request.txid).toBe(TXID)
      expect((await repository.getById(id))?.signedHex).toBe(SIGNED_HEX)
    })

    it('broadcasts nothing: sending it is the website\'s', async () => {
      await approve()

      expect(coreSpend.broadcast).toBeUndefined()
    })

    it('refuses a wallet with no seed to sign with', async () => {
      walletRepository.getCurrent.mockResolvedValue({ walletId: 'wallet1', type: 'keystore', network: 'testnet' })

      await expect(approve()).rejects.toThrow('only supported for a seedphrase wallet')
    })

    it('refuses a wallet whose Core xpub is not initialized', async () => {
      walletRepository.getCoreAccountXpub.mockResolvedValue(null)

      await expect(approve()).rejects.toThrow('Core xpub is not initialized')
    })

    it('leaves the request resolved when signing fails, so the page stops waiting', async () => {
      coreSpend.signForeignTransaction.mockRejectedValue(new Error('The transaction is already signed'))

      await expect(approve()).rejects.toThrow('already signed')

      const request = await repository.getById(id)

      expect(request?.status).toBe(CoreTransactionSignatureStatus.error)
      expect(request?.error).toMatch(/already signed/)
    })

    it('refuses a request that was already answered', async () => {
      await approve()

      await expect(approve()).rejects.toThrow('is already approved')
    })

    it('needs an id and a password', () => {
      const handler = new ApproveCoreTransactionSignatureHandler(repository, walletRepository, coreSpend)

      expect(handler.validatePayload({ id: '', password: 'test' })).toMatch(/ID/)
      expect(handler.validatePayload({ id, password: '' })).toMatch(/Password/)
      expect(handler.validatePayload({ id, password: 'test' })).toBeNull()
    })
  })

  it('persists in the original scope after a selection change during signing', async () => {
    coreSpend.signForeignTransaction.mockImplementation(async () => {
      await storage.set('currentWalletId', 'wallet2')
      return { hex: SIGNED_HEX, txid: TXID }
    })
    await approve()
    expect(walletRepository.forScope).toHaveBeenCalledWith({ network: 'testnet', walletId: 'wallet1' })
    const original = repository.forScope({ network: 'testnet', walletId: 'wallet1' })
    expect((await original.getById(id))?.signedHex).toBe(SIGNED_HEX)
    expect(await repository.getById(id)).toBeNull()
  })

  it('cannot approve an expired request', async () => {
    const now = Date.now()
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 2 * 60 * 60 * 1000)
    try {
      await expect(approve()).rejects.toThrow('not found')
      expect(coreSpend.signForeignTransaction).not.toHaveBeenCalled()
    } finally { clock.mockRestore() }
  })

  it('serializes competing approvals so a request is signed only once', async () => {
    const results = await Promise.allSettled([approve(), approve()])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(coreSpend.signForeignTransaction).toHaveBeenCalledTimes(1)
  })
  describe('turning it down', () => {
    const reject = async (payload: any = { id }): Promise<any> =>
      await new RejectCoreTransactionSignatureHandler(repository)
        .handle(event('REJECT_CORE_TRANSACTION_SIGNATURE', payload))

    it('resolves the record so the website hears about it', async () => {
      const request = await reject()

      expect(request.status).toBe(CoreTransactionSignatureStatus.rejected)
      expect(request.signedHex).toBeNull()
    })

    it('refuses one that was already answered', async () => {
      await reject()

      await expect(reject()).rejects.toThrow('is already rejected')
    })
  })

  it('refuses legacy IDs rather than guessing the wallet of an old window', async () => {
    const legacy = coreTransactionSignatureKey(ORIGIN, HEX)
    await storage.set('coreTransactionSignatures_testnet_wallet1', {
      [legacy]: { id: legacy, origin: ORIGIN, hex: HEX, status: 'pending', createdAt: Date.now(), resolvedAt: null }
    })
    await expect(approve({ id: legacy, password: 'test' })).rejects.toThrow('not found')
    expect(coreSpend.signForeignTransaction).not.toHaveBeenCalled()
  })
  it('refuses all old-window actions after renewal, while the new instance can be signed', async () => {
    const old = id
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * 60 * 60 * 1000)
    try {
      const renewed = await repository.create(coreTransactionSignatureKey(ORIGIN, HEX, { network: 'testnet', walletId: 'wallet1' }), ORIGIN, HEX)
      expect(renewed.id).not.toBe(old)
      await expect(read({ id: old })).rejects.toThrow('not found')
      await expect(approve({ id: old, password: 'test' })).rejects.toThrow('not found')
      await expect(new RejectCoreTransactionSignatureHandler(repository).handle(event('REJECT', { id: old }))).rejects.toThrow('not found')
      expect((await approve({ id: renewed.id, password: 'test' })).status).toBe('approved')
    } finally { clock.mockRestore() }
  })

  it('cannot both approve and reject one instance', async () => {
    const results = await Promise.allSettled([
      approve(), new RejectCoreTransactionSignatureHandler(repository).handle(event('REJECT', { id }))
    ])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect((await repository.getById(id))?.status).toBe('approved')
    expect(coreSpend.signForeignTransaction).toHaveBeenCalledTimes(1)
  })
  it('does not hold the queue lock while signing', async () => {
    let entered: () => void = () => {}
    let release: () => void = () => {}
    const started = new Promise<void>(resolve => { entered = resolve })
    const gate = new Promise<void>(resolve => { release = resolve })
    coreSpend.signForeignTransaction.mockImplementation(async () => { entered(); await gate; return { hex: SIGNED_HEX, txid: TXID } })
    const signing = approve()
    await started
    const other = await repository.create('other-key', ORIGIN, '0200')
    expect(other.status).toBe('pending')
    release()
    expect((await signing).status).toBe('approved')
  })
})
