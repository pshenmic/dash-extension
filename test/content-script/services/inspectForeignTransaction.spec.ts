import { PrivateKey, Script, Transaction } from 'dash-core-sdk'
import { CoreSpendService } from '../../../src/content-script/services/CoreSpendService'
import { buildCoreTransfer } from '../../../src/utils/coreTransfer'
import { CoreWalletUtxo } from '../../../src/content-script/services/CoreExplorerService'
import { CoreAddressChain } from '../../../src/types/enums/CoreAddressChain'

// Valid testnet P2PKH addresses, so the real decoding runs.
const OURS = 'yLQmwB9hninHD8Ceh2UAqLFWCzirppNLik'
const OUR_CHANGE = 'yed5KHEApak7fxVNPAVYUpHMwb4yM1bfT9'
const THEIRS = 'ySHisRjMmo2kKMXkUuojqSdftoXciGdrDV'

const wallet: any = { walletId: 'wallet1', type: 'seedphrase', network: 'testnet' }

// A txid has to be real hex here: the transaction is serialized and read back,
// so anything else comes out as zeroes and matches nothing.
const utxo = (address: string, amount: bigint, vout = 0, seed = 'a'): CoreWalletUtxo => ({
  txid: seed.repeat(63) + String(vout),
  vout,
  amount,
  address
})

const entry = (address: string, index: number, chain: CoreAddressChain): any =>
  ({ address, index, chain, derivationPath: `m/44'/1'/0'/${chain === CoreAddressChain.receiving ? 0 : 1}/${index}` })

// A transaction somebody else built out of our coins. The wallet has to read it
// for itself before anybody is asked to sign it: what it spends, where that
// goes, and what is left for the miner.
describe('reading a transaction built elsewhere', () => {
  const ourUtxo = utxo(OURS, 100_000n)
  const otherUtxo = utxo(THEIRS, 50_000n, 1, 'b')

  let coreUtxos: any
  let service: CoreSpendService

  // One input of ours, paying a stranger, with change back to us.
  const transferHex = (inputs = [ourUtxo], pays = 60_000n, change = 39_774n): string =>
    buildCoreTransfer(inputs, [{ address: THEIRS, amountDuffs: pays }], OUR_CHANGE, change, 'testnet').hex()

  beforeEach(() => {
    jest.clearAllMocks()

    coreUtxos = {
      spendable: jest.fn(async () => ({
        utxos: [ourUtxo],
        owned: new Map([
          [OURS, entry(OURS, 0, CoreAddressChain.receiving)],
          [OUR_CHANGE, entry(OUR_CHANGE, 0, CoreAddressChain.change)]
        ]),
        nextUnused: { receiving: 1, change: 1 }
      }))
    }

    service = new CoreSpendService({} as any, {} as any, coreUtxos)
  })

  it('states what leaves the wallet, where it goes and what the fee is', async () => {
    const { summary } = await service.inspectForeignTransaction(wallet, 'tpubAccountXpub', transferHex())

    expect(summary.sources).toEqual([
      { txid: ourUtxo.txid, vout: 0, address: OURS, amountDuffs: '100000' }
    ])
    expect(summary.spentDuffs).toBe('100000')
    expect(summary.sentDuffs).toBe('99774')
    expect(summary.feeDuffs).toBe('226')
  })

  it('marks the outputs that come back to the wallet', async () => {
    const { summary } = await service.inspectForeignTransaction(wallet, 'tpubAccountXpub', transferHex())

    expect(summary.recipients).toEqual([
      { address: THEIRS, amountDuffs: '60000', ours: false },
      { address: OUR_CHANGE, amountDuffs: '39774', ours: true }
    ])
  })

  it('refuses an input the wallet does not own', async () => {
    // Built from an output of somebody else's: there is no key for it, and what
    // leaves the wallet could not be stated either.
    await expect(service.inspectForeignTransaction(wallet, 'tpubAccountXpub', transferHex([otherUtxo])))
      .rejects.toThrow('is not an unspent output of this wallet')
  })

  it('refuses an input that is already spent as far as the wallet can see', async () => {
    coreUtxos.spendable.mockResolvedValue({ utxos: [], owned: new Map(), nextUnused: { receiving: 1, change: 1 } })

    await expect(service.inspectForeignTransaction(wallet, 'tpubAccountXpub', transferHex()))
      .rejects.toThrow('is not an unspent output of this wallet')
  })

  it('refuses an input that already carries a signature', async () => {
    const transaction = Transaction.fromHex(transferHex())
    // Before signing, an input holds the locking script of the output it
    // spends. Anything else there is a signature already on it, and those are
    // no longer the bytes anyone was shown.
    transaction.inputs[0].scriptSig = Script.fromBytes(new Uint8Array(107).fill(1))

    await expect(service.inspectForeignTransaction(wallet, 'tpubAccountXpub', transaction.hex()))
      .rejects.toThrow('already signed, or does not spend')
  })

  it('fills in an empty input script, which is the other way to send it unsigned', async () => {
    const transaction = Transaction.fromHex(transferHex())
    transaction.inputs[0].scriptSig = Script.fromBytes(new Uint8Array())

    const { summary } = await service.inspectForeignTransaction(wallet, 'tpubAccountXpub', transaction.hex())

    expect(summary.sources).toHaveLength(1)
  })

  it('refuses a transaction that pays out more than it spends', async () => {
    await expect(service.inspectForeignTransaction(wallet, 'tpubAccountXpub', transferHex([ourUtxo], 90_000n, 50_000n)))
      .rejects.toThrow('pays out more than its inputs hold')
  })

  it('refuses a transaction that spends nothing', async () => {
    const empty = new Transaction([], [])

    await expect(service.inspectForeignTransaction(wallet, 'tpubAccountXpub', empty.hex()))
      .rejects.toThrow('spends nothing')
  })

  it('signs the inspected bytes without changing outputs or broadcasting', async () => {
    const key = PrivateKey.fromBytes(new Uint8Array(32).fill(7), 'testnet')
    const address = key.getAddress()
    const input = utxo(address, 100000n)
    coreUtxos.spendable.mockResolvedValue({ utxos: [input], owned: new Map([[address, entry(address, 0, CoreAddressChain.receiving)]]) })
    const { deriveCoreAddressKeyAtIndex } = jest.requireMock('../../../src/utils/coreAddresses')
    deriveCoreAddressKeyAtIndex.mockResolvedValue(key)
    const coreSDK = { broadcastTransaction: jest.fn() }
    service = new CoreSpendService({} as any, coreSDK as any, coreUtxos)
    const hex = transferHex([input])
    const original = Transaction.fromHex(hex)
    const signed = await service.signForeignTransaction(wallet, 'password', hex, 'tpub')
    const decoded = Transaction.fromHex(signed.hex)
    expect(decoded.outputs.map(output => output.bytes())).toEqual(original.outputs.map(output => output.bytes()))
    expect(decoded.inputs[0].getTxIdHex()).toBe(input.txid)
    expect(decoded.inputs[0].scriptSig.bytes().length).toBeGreaterThan(25)
    expect(signed.txid).toBe(decoded.hash())
    expect(coreSDK.broadcastTransaction).not.toHaveBeenCalled()
  })
  it('refuses duplicate outpoints in both inspection and signing', async () => {
    const hex = transferHex([ourUtxo, ourUtxo])
    expect(Transaction.fromHex(hex).inputs).toHaveLength(2)
    await expect(service.inspectForeignTransaction(wallet, 'tpub', hex)).rejects.toThrow('Duplicate transaction input')
    await expect(service.signForeignTransaction(wallet, 'password', hex, 'tpub')).rejects.toThrow('Duplicate transaction input')
  })

  it('refuses a transaction with no outputs', async () => {
    const transaction = Transaction.fromHex(transferHex())
    transaction.outputs = []
    await expect(service.inspectForeignTransaction(wallet, 'tpub', transaction.hex())).rejects.toThrow('no outputs')
  })

  it('refuses malformed and trailing bytes', async () => {
    await expect(service.inspectForeignTransaction(wallet, 'tpub', 'xyz')).rejects.toThrow('Invalid transaction hex')
    await expect(service.inspectForeignTransaction(wallet, 'tpub', transferHex() + '00')).rejects.toThrow()
  })

  it('preserves the amount of an output with no standard address', async () => {
    const transaction = Transaction.fromHex(transferHex())
    transaction.outputs[0].script = Script.fromBytes(new Uint8Array([0x6a]))
    const { summary } = await service.inspectForeignTransaction(wallet, 'tpub', transaction.hex())
    expect(summary.recipients[0]).toEqual({ address: null, amountDuffs: '60000', ours: false })
    expect(summary.feeDuffs).toBe('226')
  })
})

// Derivation is supplied by the wallet; transaction serialization and signing
// remain real SDK operations in this regression.
jest.mock('../../../src/utils', () => ({
  ...jest.requireActual('../../../src/utils'), deriveWalletHdKey: jest.fn(() => 'hdKey')
}))
jest.mock('../../../src/utils/coreAddresses', () => ({
  ...jest.requireActual('../../../src/utils/coreAddresses'), deriveCoreAddressKeyAtIndex: jest.fn()
}))
