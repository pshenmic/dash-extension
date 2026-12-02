import { ApproveCoreTransactionSignatureHandler } from '../../../../src/content-script/api/private/coreTransactionSignatures/approveCoreTransactionSignature'
import { GetCoreTransactionSignatureHandler } from '../../../../src/content-script/api/private/coreTransactionSignatures/getCoreTransactionSignature'
import { RejectCoreTransactionSignatureHandler } from '../../../../src/content-script/api/private/coreTransactionSignatures/rejectCoreTransactionSignature'
import { RequestCoreTransactionSignatureHandler } from '../../../../src/content-script/api/public/requestCoreTransactionSignature'
import { CoreTransactionSignaturesRepository } from '../../../../src/content-script/repository/CoreTransactionSignaturesRepository'
import { MemoryStorageAdapter } from '../../../../src/content-script/storage/memoryStorageAdapter'
import { CoreTransactionSignatureStatus } from '../../../../src/types/enums/CoreTransactionSignatureStatus'
import { coreTransactionSignatureId } from '../../../../src/utils/coreTransactionSignature'
import { MAX_SIGNED_CORE_TRANSACTION_HEX, MESSAGING_TIMEOUT } from '../../../../src/constants'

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

  beforeEach(async () => {
    jest.clearAllMocks()

    storage = new MemoryStorageAdapter()
    await storage.set('network', 'testnet')
    await storage.set('currentWalletId', 'wallet1')
    // One module-level cache is shared by every MemoryStorageAdapter.
    await storage.set('coreTransactionSignatures_testnet_wallet1', {})

    repository = new CoreTransactionSignaturesRepository(storage)
    id = coreTransactionSignatureId(ORIGIN, HEX)
    await repository.create(id, ORIGIN, HEX)

    walletRepository = {
      getCurrent: jest.fn(async () => ({ walletId: 'wallet1', type: 'seedphrase', network: 'testnet' })),
      getCoreAccountXpub: jest.fn(async () => 'tpubAccountXpub')
    }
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

    it('opens a new attempt for the same hex without resetting the rejected attempt', async () => {
      const handler = new RequestCoreTransactionSignatureHandler(repository)
      const request = async (attemptId?: string, poll?: boolean): Promise<any> =>
        await handler.handle(event('REQUEST_CORE_TRANSACTION_SIGNATURE', { hex: HEX, attemptId, poll }), { origin: ORIGIN, appConnect: null })

      const first = await request('a'.repeat(32))
      await reject({ id: first.request.id })

      const retry = await request('b'.repeat(32))
      expect(retry.request.id).not.toBe(first.request.id)
      expect(retry.request.status).toBe(CoreTransactionSignatureStatus.pending)

      await approve({ id: retry.request.id, password: 'test' })
      expect((await request('a'.repeat(32), true)).request.status).toBe(CoreTransactionSignatureStatus.rejected)
      expect((await request('b'.repeat(32), true)).request).toMatchObject({
        id: retry.request.id,
        status: CoreTransactionSignatureStatus.approved,
        signedHex: SIGNED_HEX,
        txid: TXID
      })
      expect((await request()).request.id).toBe(id)
      await expect(request('c'.repeat(32), true)).rejects.toThrow('not found')
    })

    it('keeps a new attempt and a concurrent decision in the same wallet', async () => {
      const handler = new RequestCoreTransactionSignatureHandler(new CoreTransactionSignaturesRepository(storage))
      const [retry] = await Promise.all([
        handler.handle(event('REQUEST_CORE_TRANSACTION_SIGNATURE', { hex: HEX, attemptId: 'b'.repeat(32) }), { origin: ORIGIN, appConnect: null }),
        reject()
      ])

      expect((await repository.getById(id))?.status).toBe(CoreTransactionSignatureStatus.rejected)
      expect((await repository.getById(retry.request.id))?.status).toBe(CoreTransactionSignatureStatus.pending)
    })

    it('counts signed bytes and evicts old results before hitting the request count limit', async () => {
      const now = Date.now()
      const largeHex = 'ab'.repeat(MAX_SIGNED_CORE_TRANSACTION_HEX / 2)
      const clock = jest.spyOn(Date, 'now').mockReturnValue(now - MESSAGING_TIMEOUT - 1)

      try {
        for (let index = 0; index < 3; index++) {
          const oldId = index.toString(16).repeat(64)
          await repository.create(oldId, ORIGIN, largeHex)
          await repository.approve(oldId, largeHex, TXID)
        }
        clock.mockReturnValue(now)

        const nextId = 'f'.repeat(64)
        await expect(repository.create(nextId, ORIGIN, largeHex)).resolves.toMatchObject({ id: nextId, status: 'pending' })
        await expect(repository.getById('0'.repeat(64))).resolves.toBeNull()
        await expect(repository.getById('2'.repeat(64))).resolves.toMatchObject({ status: 'approved' })
        await expect(repository.getById(id)).resolves.toMatchObject({ status: 'pending' })
      } finally {
        clock.mockRestore()
      }
    })

    it('allows pre-existing pending requests to be approved when their actual data fits', async () => {
      const largeHex = 'ab'.repeat(MAX_SIGNED_CORE_TRANSACTION_HEX / 2)
      const oldIds = ['1'.repeat(64), '2'.repeat(64), '3'.repeat(64)]
      const pending = await repository.getById(id)
      const requests = Object.fromEntries(oldIds.map(oldId => [oldId, {
        ...pending,
        id: oldId,
        hex: largeHex,
        createdAt: Date.now(),
        resolvedAt: null
      }]))
      await storage.set('coreTransactionSignatures_testnet_wallet1', requests)

      await expect(repository.approve(oldIds[0], largeHex, TXID)).resolves.toMatchObject({ status: 'approved' })
      await expect(repository.getById(oldIds[1])).resolves.toMatchObject({ status: 'pending' })
      await expect(repository.getById(oldIds[2])).resolves.toMatchObject({ status: 'pending' })
    })
  })
})
