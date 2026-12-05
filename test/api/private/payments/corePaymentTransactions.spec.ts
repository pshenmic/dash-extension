import { PrivateKey, Transaction } from 'dash-core-sdk'
import { ApprovePaymentRequestHandler } from '../../../../src/content-script/api/private/payments/approvePaymentRequest'
import { EstimatePaymentRequestHandler } from '../../../../src/content-script/api/private/payments/estimatePaymentRequest'
import { PaymentRequestsRepository } from '../../../../src/content-script/repository/PaymentRequestsRepository'
import { MemoryStorageAdapter } from '../../../../src/content-script/storage/memoryStorageAdapter'
import { installWebLocks } from '../../../helpers/webLocks'
import { CoreUtxosService } from '../../../../src/content-script/services/CoreUtxosService'
import { CoreSpendService } from '../../../../src/content-script/services/CoreSpendService'
import { PaymentNotSentError } from '../../../../src/content-script/errors/PaymentNotSentError'
import { CoreAddressChain } from '../../../../src/types/enums/CoreAddressChain'
import { PaymentRequest } from '../../../../src/types/PaymentRequest'
import { PaymentRequestStatus } from '../../../../src/types/enums/PaymentRequestStatus'
import { deriveCoreAddressesFromXpub, deriveCoreAddressKeyAtIndex } from '../../../../src/utils/coreAddresses'
import { coreAddressToScript, deriveWalletHdKey, hexToBytes } from '../../../../src/utils'

jest.mock('../../../../src/utils/coreAddresses', () => {
  const actual = jest.requireActual('../../../../src/utils/coreAddresses')
  return {
    ...actual,
    deriveCoreAddressesFromXpub: jest.fn(),
    deriveCoreAddressKeyAtIndex: jest.fn()
  }
})

jest.mock('../../../../src/utils', () => {
  const actual = jest.requireActual('../../../../src/utils')
  return {
    ...actual,
    deriveWalletHdKey: jest.fn(),
    decryptMnemonic: jest.fn(() => 'mnemonic')
  }
})

const deriveCoreAddressesFromXpubMock = deriveCoreAddressesFromXpub as jest.MockedFunction<typeof deriveCoreAddressesFromXpub>
const deriveCoreAddressKeyAtIndexMock = deriveCoreAddressKeyAtIndex as jest.MockedFunction<typeof deriveCoreAddressKeyAtIndex>
const deriveWalletHdKeyMock = deriveWalletHdKey as jest.MockedFunction<typeof deriveWalletHdKey>

// Valid testnet addresses, so the real address decoding and signing run.
const RECEIVING = ['yWjF8BxE6xr3hew5FUVNBdZhQLcLQq7Tej', 'yWjGKfvcPT5nPTkqFX7H2EQ764Hp5PrCff']
const CHANGE = ['yVMvvEvrZVRvBcyvG4w8VLbbko3EuPcQLA', 'yVMx7iuEqyfesRogG7Z3KwS1SWiibPVUfh']
const RECIPIENT = 'yVUKAMNURsDaGB4GFZgJUmYBoBJTW32stY'
// One input, recipient plus change: 226 bytes at 1 duff/byte.
const FEE = 226n

describe('Core payment transactions through payment handlers', () => {
  let coreExplorer: any
  let coreSDK: any
  let walletRepository: any
  let coreSpend: CoreSpendService
  let repository: PaymentRequestsRepository
  let estimate: EstimatePaymentRequestHandler
  let approve: ApprovePaymentRequestHandler
  let uninstallWebLocks: () => void
  let sequence = 0

  const wallet: any = {
    walletId: 'abcdef',
    type: 'seedphrase',
    network: 'testnet',
    label: null,
    encryptedMnemonic: 'encryptedMnemonic',
    seedHash: null,
    currentIdentity: null
  }

  const request = (overrides: Partial<PaymentRequest> = {}): PaymentRequest => ({
    id: `realPayment${sequence}`,
    origin: 'https://shop.example',
    network: 'testnet',
    walletId: 'abcdef',
    address: RECIPIENT,
    addressType: 'core',
    amountDuffs: '10000',
    fromAddress: null,
    status: PaymentRequestStatus.pending,
    createdAt: Date.now(),
    source: 'core',
    feeDuffs: null,
    transactions: [],
    result: null,
    error: null,
    ...overrides
  })

  const price = async (overrides: Partial<PaymentRequest> = {}): Promise<any> => {
    await repository.save(request(overrides))
    return await estimate.handle({ payload: { id: request().id, source: 'core' } } as any)
  }

  const confirm = async (password: string | undefined = 'password'): Promise<any> =>
    await approve.handle({ payload: { id: request().id, source: 'core', confirmedFeeDuffs: FEE.toString(), password } } as any)

  // Stop after persistence so tests can inspect the signed transaction without
  // putting it on the network. The next confirmation uses the recorded bytes.
  const recordSignedPayment = async (overrides: Partial<PaymentRequest> = {}): Promise<PaymentRequest> => {
    await repository.save(request(overrides))
    const send = jest.spyOn(coreSpend, 'rebroadcast').mockRejectedValueOnce(new Error('Send interrupted'))
    await expect(confirm()).rejects.toThrow('Send interrupted')
    send.mockRestore()
    return await repository.getById(request().id) as PaymentRequest
  }

  beforeAll(() => { uninstallWebLocks = installWebLocks() })
  afterAll(() => { uninstallWebLocks() })

  beforeEach(() => {
    jest.clearAllMocks()
    sequence += 1

    const scoped = { getCurrent: jest.fn(async () => wallet), getCoreAccountXpub: jest.fn(async () => 'tpubAccountXpub') }
    walletRepository = { getCurrent: jest.fn(async () => wallet), forScope: jest.fn(() => scoped) }
    coreExplorer = {
      getXpubSummary: jest.fn(async () => ({ nextUnused: { receiving: 1, change: 1 } })),
      getAddressesUtxos: jest.fn(async () => [{ txid: 'a'.repeat(64), vout: 0, amount: 100_000n, address: RECEIVING[0] }]),
      getOutpointSpender: jest.fn(async () => null)
    }
    coreSDK = {
      broadcastTransaction: jest.fn(async () => ({})),
      getTransaction: jest.fn(async () => { throw new Error('Transaction not found') })
    }

    deriveCoreAddressesFromXpubMock.mockImplementation((_sdk, _xpub, _network, _account, chain, count, start = 0) => {
      const isReceiving = chain === CoreAddressChain.receiving
      const pool = isReceiving ? RECEIVING : CHANGE

      return Array.from({ length: count }, (_, offset) => ({
        address: pool[start + offset],
        derivationPath: `m/44'/1'/0'/${isReceiving ? 0 : 1}/${start + offset}`,
        index: start + offset,
        chain
      }))
    })
    deriveCoreAddressKeyAtIndexMock.mockImplementation(async (_hdKey, _network, _account, chain, index) => {
      const privateKey: any = PrivateKey.fromBytes(new Uint8Array(32).fill(7), 'testnet')
      privateKey.getAddress = (): string => (chain === CoreAddressChain.receiving ? RECEIVING : CHANGE)[index]

      return privateKey
    })
    deriveWalletHdKeyMock.mockReturnValue('walletHdKey' as any)

    const coreUtxos = new CoreUtxosService({} as any, coreExplorer)

    coreSpend = new CoreSpendService({} as any, coreSDK, coreUtxos)
    repository = new PaymentRequestsRepository(new MemoryStorageAdapter())
    estimate = new EstimatePaymentRequestHandler(repository, walletRepository, coreSpend)
    approve = new ApprovePaymentRequestHandler(repository, walletRepository, coreSpend, coreExplorer)
  })

  it('prices the exact amount and fee without signing or broadcasting', async () => {
    expect(await price()).toEqual({ source: 'core', amountDuffs: '10000', feeDuffs: FEE.toString(), totalDuffs: '10226' })
    expect(deriveWalletHdKeyMock).not.toHaveBeenCalled()
    expect(coreSDK.broadcastTransaction).not.toHaveBeenCalled()
  })

  it('persists a signed transaction paying exactly the amount before any broadcast', async () => {
    const save = repository.save.bind(repository)
    jest.spyOn(repository, 'save').mockImplementation(async (stored) => {
      if (stored.transactions.length > 0) expect(coreSDK.broadcastTransaction).not.toHaveBeenCalled()
      await save(stored)
    })
    const stored = await recordSignedPayment()
    const [recorded] = stored.transactions as any[]
    const transaction = Transaction.fromBytes(hexToBytes(recorded.hex))

    expect(coreSDK.broadcastTransaction).not.toHaveBeenCalled()
    expect(stored.feeDuffs).toBe(FEE.toString())
    expect(recorded).toMatchObject({ type: 'core', txid: transaction.hash() })
    expect(transaction.outputs[0].satoshis).toBe(10_000n)
    expect(transaction.outputs[0].script.bytes()).toEqual(coreAddressToScript(RECIPIENT, 'testnet').bytes())
    expect(transaction.outputs[1].satoshis).toBe(100_000n - 10_000n - FEE)
  })

  it('prices only the outputs of the specified fromAddress', async () => {
    await price({ fromAddress: RECEIVING[0] })
    expect(coreExplorer.getAddressesUtxos).toHaveBeenCalledWith([RECEIVING[0]], 'testnet')
  })

  it('funds from that address and sends change to the internal chain', async () => {
    const stored = await recordSignedPayment({ fromAddress: RECEIVING[0] })
    const transaction = Transaction.fromBytes(hexToBytes(stored.transactions[0].hex as string))
    expect(coreExplorer.getAddressesUtxos).toHaveBeenCalledWith([RECEIVING[0]], 'testnet')
    expect(transaction.inputs).toHaveLength(1)
    expect(transaction.inputs[0].txId).toBe('a'.repeat(64))
    expect(transaction.outputs[0].satoshis).toBe(10_000n)
    expect(transaction.outputs[1].script.bytes()).toEqual(coreAddressToScript(CHANGE[1], 'testnet').bytes())
  })

  it('names the address when its outputs cannot cover the payment', async () => {
    coreExplorer.getAddressesUtxos.mockResolvedValue([{ txid: 'a'.repeat(64), vout: 0, amount: 5_000n, address: RECEIVING[0] }])
    await expect(price({ fromAddress: RECEIVING[0] }))
      .rejects.toThrow(`Insufficient funds: 5000 duffs available across 1 unspent output, need 10000 duffs plus fee on ${RECEIVING[0]}`)
  })

  it('says so when the specified address holds nothing', async () => {
    coreExplorer.getAddressesUtxos.mockResolvedValue([])
    await expect(price({ fromAddress: RECEIVING[1] })).rejects.toThrow(`Core address ${RECEIVING[1]} has no unspent outputs`)
  })

  it('refuses to price or sign from an address the wallet does not derive', async () => {
    const fromAddress = 'yQLB9TWhrhH2AexCwFqHDMF1DiFE4KgPRD'
    await expect(price({ fromAddress })).rejects.toThrow('Source address not found in this wallet')
    await expect(confirm()).rejects.toThrow('Source address not found in this wallet')
    expect(coreSDK.broadcastTransaction).not.toHaveBeenCalled()
  })

  it('retries the same bytes after a send failure, without signing again', async () => {
    const stored = await recordSignedPayment()
    const recorded = stored.transactions[0]
    if (recorded.type !== 'core') throw new Error('Expected Core transaction')
    coreSDK.broadcastTransaction.mockRejectedValueOnce(new Error('No node answered'))
    await expect(confirm(undefined)).rejects.toThrow('No node answered')
    expect((await confirm(undefined)).request.result).toMatchObject({ delivery: 'sent', transactions: [{ type: 'core', txid: recorded.txid }] })
    const [first, second] = coreSDK.broadcastTransaction.mock.calls.map(([bytes]: [Uint8Array]) => Buffer.from(bytes).toString('hex'))
    expect(first).toBe(recorded.hex)
    expect(second).toBe(first)
    expect(deriveWalletHdKeyMock).toHaveBeenCalledTimes(1)
  })

  it('completes when the network already has the transaction', async () => {
    await recordSignedPayment()
    coreSDK.broadcastTransaction.mockRejectedValueOnce(new Error('txn-already-known'))
    coreSDK.getTransaction.mockResolvedValueOnce({})
    expect((await confirm(undefined)).request.status).toBe(PaymentRequestStatus.completed)
  })

  it('finally fails a transaction whose input another transaction spent', async () => {
    await recordSignedPayment()
    coreSDK.broadcastTransaction.mockRejectedValueOnce(new Error('bad-txns-inputs-missingorspent'))
    coreExplorer.getOutpointSpender.mockResolvedValueOnce('c'.repeat(64))
    await expect(confirm(undefined)).rejects.toBeInstanceOf(PaymentNotSentError)
    expect((await repository.getById(request().id))?.status).toBe(PaymentRequestStatus.failed)
  })

  it('keeps processing when broadcast and explorer results are unknown', async () => {
    await recordSignedPayment()
    coreSDK.broadcastTransaction.mockRejectedValueOnce(new Error('No node answered'))
    coreExplorer.getOutpointSpender.mockRejectedValueOnce(new Error('Core explorer error'))
    await expect(confirm(undefined)).rejects.toThrow('No node answered')
    expect((await repository.getById(request().id))?.status).toBe(PaymentRequestStatus.processing)
  })
})
