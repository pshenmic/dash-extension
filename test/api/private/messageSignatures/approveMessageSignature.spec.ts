import { GetMessageSignatureHandler } from '../../../../src/content-script/api/private/messageSignatures/getMessageSignature'
import { RejectMessageSignatureHandler } from '../../../../src/content-script/api/private/messageSignatures/rejectMessageSignature'
import { installWebLocks } from '../../../helpers/webLocks'
import { base64 } from '@scure/base'
import { Network, PrivateKey, recoverMessageSigner } from 'dash-core-sdk'
import { ApproveMessageSignatureHandler } from '../../../../src/content-script/api/private/messageSignatures/approveMessageSignature'
import { MessageSignaturesRepository } from '../../../../src/content-script/repository/MessageSignaturesRepository'
import { MemoryStorageAdapter } from '../../../../src/content-script/storage/memoryStorageAdapter'
import { MessageSignatureStatus } from '../../../../src/types/enums/MessageSignatureStatus'
import { messageSignatureKey } from '../../../../src/utils/messageSignature'

// The address key comes out of the seed; the derivation has its own tests, and
// it is the piece that refuses an address the wallet does not own.
jest.mock('../../../../src/utils/coreAddresses', () => {
  const actual = jest.requireActual('../../../../src/utils/coreAddresses')
  return {
    ...actual,
    deriveCoreAddressPrivateKey: jest.fn()
  }
})

const { deriveCoreAddressPrivateKey } = jest.requireMock('../../../../src/utils/coreAddresses')

const ORIGIN = 'https://app.example.com'
const MESSAGE = 'Sign in to app.example.com, nonce 4f2a'

describe('ApproveMessageSignatureHandler', () => {
  // A real key, so the signature can be verified the way a website will.
  const addressKey = PrivateKey.fromBytes(new Uint8Array(32).fill(7), 'testnet')
  const ADDRESS = addressKey.getAddress()

  let storage: MemoryStorageAdapter
  let repository: MessageSignaturesRepository
  let walletRepository: any
  let sdk: any
  let coreExplorer: any
  let handler: ApproveMessageSignatureHandler
  let id: string

  const event = (payload: any): any =>
    ({ id: '1', context: 'dash-extension', method: 'APPROVE_MESSAGE_SIGNATURE', type: 'request', payload })

  const approve = async (payload: any = { id, password: 'test' }): Promise<any> =>
    await handler.handle(event(payload))

  let uninstallLocks: () => void
  beforeAll(() => { uninstallLocks = installWebLocks() })
  afterAll(() => { uninstallLocks() })

  beforeEach(async () => {
    jest.clearAllMocks()

    storage = new MemoryStorageAdapter()
    await storage.set('network', 'testnet')
    await storage.set('currentWalletId', 'wallet1')
    // Every MemoryStorageAdapter shares one module-level cache, so a record
    // written by the previous test is still there.
    await storage.set('messageSignatures_testnet_wallet1', {})

    repository = new MessageSignaturesRepository(storage)
    const requestKey = messageSignatureKey(ORIGIN, MESSAGE, ADDRESS, { network: 'testnet', walletId: 'wallet1' })
    id = (await repository.create(requestKey, ORIGIN, MESSAGE, ADDRESS)).id

    deriveCoreAddressPrivateKey.mockResolvedValue({ bytes: () => addressKey.bytes() })

    walletRepository = {
      getCurrent: jest.fn(async () => ({ walletId: 'wallet1', type: 'seedphrase', network: 'testnet' })),
      getCoreAccountXpub: jest.fn(async () => 'tpubAccountXpub')
    }
    walletRepository.forScope = jest.fn(() => walletRepository)
    sdk = {}
    coreExplorer = { getXpubSummary: jest.fn(async () => ({ nextUnused: { receiving: 1, change: 1 } })) }

    handler = new ApproveMessageSignatureHandler(repository, walletRepository, sdk, coreExplorer)
  })

  it('produces a signature a website can verify against the address', async () => {
    const request = await approve()

    // What Dash Core's verifymessage does: recover the signer and compare.
    const recovered = recoverMessageSigner(MESSAGE, base64.decode(request.signature as string))

    expect(recovered.getAddress(Network.Testnet)).toBe(ADDRESS)
  })

  it('signs the message as given, in the standard compact format', async () => {
    const request = await approve()

    expect(base64.decode(request.signature as string)).toHaveLength(65)
    expect(request.status).toBe(MessageSignatureStatus.approved)
    expect(request.address).toBe(ADDRESS)
    expect((await repository.getById(id))?.signature).toBe(request.signature)
  })

  it('signs the address the website asked for, not one the screen passes', async () => {
    await approve({ id, password: 'test', address: 'yNotTheOneAsked' })

    expect(deriveCoreAddressPrivateKey).toHaveBeenCalledWith(
      expect.anything(), 'test', 'tpubAccountXpub', ADDRESS, { receiving: 1, change: 1 }, expect.anything(), 0
    )
  })

  it('refuses a wallet with no seed to derive the address key from', async () => {
    walletRepository.getCurrent.mockResolvedValue({ walletId: 'wallet1', type: 'keystore', network: 'testnet' })

    await expect(approve()).rejects.toThrow('only supported for a seedphrase wallet')
  })

  it('refuses a wallet whose Core xpub is not initialized', async () => {
    walletRepository.getCoreAccountXpub.mockResolvedValue(null)

    await expect(approve()).rejects.toThrow('Core xpub is not initialized')
  })

  it('leaves the request resolved when signing fails, so the page stops waiting', async () => {
    deriveCoreAddressPrivateKey.mockRejectedValue(new Error('Core address yFoo is not one of this wallet\'s own addresses'))

    await expect(approve()).rejects.toThrow('not one of this wallet')

    const request = await repository.getById(id)

    expect(request?.status).toBe(MessageSignatureStatus.error)
    expect(request?.error).toMatch(/not one of this wallet/)
  })

  it('refuses a request that was already answered', async () => {
    await approve()

    await expect(approve()).rejects.toThrow('is already approved')
  })

  it('refuses an unknown request', async () => {
    await expect(approve({ id: 'f'.repeat(64), password: 'test' })).rejects.toThrow('not found')
  })

  it('needs an id and a password', () => {
    expect(handler.validatePayload({ id: '', password: 'test' })).toMatch(/ID/)
    expect(handler.validatePayload({ id, password: '' })).toMatch(/Password/)
    expect(handler.validatePayload({ id, password: 'test' })).toBeNull()
  })
  it('keeps xpub and signature persistence in the original wallet scope', async () => {
    coreExplorer.getXpubSummary.mockImplementation(async () => {
      await storage.set('currentWalletId', 'wallet2')
      await storage.set('network', 'mainnet')
      return { nextUnused: { receiving: 1, change: 1 } }
    })
    const result = await approve()
    expect(walletRepository.forScope).toHaveBeenCalledWith({ network: 'testnet', walletId: 'wallet1' })
    expect((await repository.forScope({ network: 'testnet', walletId: 'wallet1' }).getById(id))?.signature).toBe(result.signature)
    expect(await repository.getById(id)).toBeNull()
    expect(recoverMessageSigner(MESSAGE, base64.decode(result.signature)).getAddress(Network.Testnet)).toBe(ADDRESS)
  })

  it('refuses an expired request before derivation', async () => {
    const now = Date.now()
    const clock = jest.spyOn(Date, 'now').mockReturnValue(now + 2 * 60 * 60 * 1000)
    try {
      await expect(approve()).rejects.toThrow('not found')
      expect(deriveCoreAddressPrivateKey).not.toHaveBeenCalled()
    } finally { clock.mockRestore() }
  })

  it('signs once under concurrent approval', async () => {
    const results = await Promise.allSettled([approve(), approve()])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(deriveCoreAddressPrivateKey).toHaveBeenCalledTimes(1)
  })
  it('refuses a derived key that disagrees with the stored address', async () => {
    const other = PrivateKey.fromBytes(new Uint8Array(32).fill(8), 'testnet')
    deriveCoreAddressPrivateKey.mockResolvedValueOnce({ bytes: () => other.bytes() })
    await expect(approve()).rejects.toThrow('Derived key does not match Core address')
    expect((await repository.getById(id))?.signature).toBeNull()
  })

  it('refuses legacy IDs before deriving any key', async () => {
    const legacy = messageSignatureKey(ORIGIN, MESSAGE, ADDRESS)
    await storage.set('messageSignatures_testnet_wallet1', {
      [legacy]: { id: legacy, origin: ORIGIN, message: MESSAGE, address: ADDRESS, status: 'pending', createdAt: Date.now(), resolvedAt: null }
    })
    await expect(approve({ id: legacy, password: 'test' })).rejects.toThrow('not found')
    expect(deriveCoreAddressPrivateKey).not.toHaveBeenCalled()
  })
  it('refuses old-window get/approve/reject after renewal', async () => {
    const old = id
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * 60 * 60 * 1000)
    try {
      const renewed = await repository.create(messageSignatureKey(ORIGIN, MESSAGE, ADDRESS, { network: 'testnet', walletId: 'wallet1' }), ORIGIN, MESSAGE, ADDRESS)
      expect(renewed.id).not.toBe(old)
      await expect(new GetMessageSignatureHandler(repository).handle(event({ id: old }))).rejects.toThrow('not found')
      await expect(approve({ id: old, password: 'test' })).rejects.toThrow('not found')
      await expect(new RejectMessageSignatureHandler(repository).handle(event({ id: old }))).rejects.toThrow('not found')
      expect((await approve({ id: renewed.id, password: 'test' })).status).toBe('approved')
    } finally { clock.mockRestore() }
  })

  it('cannot both approve and reject one instance', async () => {
    const results = await Promise.allSettled([approve(), new RejectMessageSignatureHandler(repository).handle(event({ id }))])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(deriveCoreAddressPrivateKey).toHaveBeenCalledTimes(1)
  })
  it('does not hold the queue lock while deriving a signing key', async () => {
    let entered: () => void = () => {}
    let release: () => void = () => {}
    const started = new Promise<void>(resolve => { entered = resolve })
    const gate = new Promise<void>(resolve => { release = resolve })
    deriveCoreAddressPrivateKey.mockImplementation(async () => { entered(); await gate; return { bytes: () => addressKey.bytes() } })
    const signing = approve()
    await started
    const other = await repository.create('other-key', ORIGIN, 'other message', ADDRESS)
    expect(other.status).toBe('pending')
    release()
    expect((await signing).status).toBe('approved')
  })
})
