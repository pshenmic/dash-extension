import { CoreUtxosService } from '../../../src/content-script/services/CoreUtxosService'
import { CoreAddressChain } from '../../../src/types/enums/CoreAddressChain'

const XPUB = 'tpubAccountXpub'

const wallet: any = { walletId: 'wallet1', type: 'seedphrase', network: 'testnet' }

const utxo = (address: string, amount: bigint, vout = 0): any => ({
  txid: 'a'.repeat(64), vout, amount, address
})

const entry = (address: string, chain: CoreAddressChain, index: number): any => ({
  address, chain, index, derivationPath: `m/44'/1'/0'/${chain}/${index}`
})

// What the user is offered when a website asks where to spend from: the coins
// that are there right now, biggest first.
describe('CoreUtxosService.fundedAddresses', () => {
  let service: CoreUtxosService
  let spendable: jest.SpyInstance

  const withSpendable = (utxos: any[], owned: Array<[string, any]>): void => {
    spendable.mockResolvedValue({
      utxos,
      owned: new Map(owned),
      nextUnused: { [CoreAddressChain.receiving]: 2, [CoreAddressChain.change]: 1 }
    } as any)
  }

  beforeEach(() => {
    service = new CoreUtxosService({} as any, {} as any)
    spendable = jest.spyOn(service, 'spendable')
  })

  it('sums the outputs of each address and sorts by what they hold', async () => {
    withSpendable(
      [
        utxo('yPoor', 10_000n),
        utxo('yRich', 300_000n),
        utxo('yRich', 200_000n, 1),
        utxo('yMiddle', 100_000n)
      ],
      [
        ['yPoor', entry('yPoor', CoreAddressChain.receiving, 0)],
        ['yRich', entry('yRich', CoreAddressChain.receiving, 1)],
        ['yMiddle', entry('yMiddle', CoreAddressChain.receiving, 2)]
      ]
    )

    const funded = await service.fundedAddresses(wallet, XPUB)

    expect(funded.map(address => [address.address, address.balanceDuffs.toString()])).toEqual([
      ['yRich', '500000'],
      ['yMiddle', '100000'],
      ['yPoor', '10000']
    ])
  })

  it('keeps the chain of each address, so the caller can leave change out', async () => {
    withSpendable(
      [utxo('yRecv', 100_000n), utxo('yChange', 900_000n)],
      [
        ['yRecv', entry('yRecv', CoreAddressChain.receiving, 0)],
        ['yChange', entry('yChange', CoreAddressChain.change, 0)]
      ]
    )

    const funded = await service.fundedAddresses(wallet, XPUB)

    expect(funded.map(address => address.chain)).toEqual([CoreAddressChain.change, CoreAddressChain.receiving])
  })

  it('leaves out an address with nothing on it', async () => {
    withSpendable(
      [utxo('yRecv', 100_000n)],
      [
        ['yRecv', entry('yRecv', CoreAddressChain.receiving, 0)],
        ['yEmpty', entry('yEmpty', CoreAddressChain.receiving, 1)]
      ]
    )

    const funded = await service.fundedAddresses(wallet, XPUB)

    expect(funded.map(address => address.address)).toEqual(['yRecv'])
  })

  it('orders two addresses holding the same amount by their index', async () => {
    withSpendable(
      [utxo('ySecond', 50_000n), utxo('yFirst', 50_000n)],
      [
        ['ySecond', entry('ySecond', CoreAddressChain.receiving, 5)],
        ['yFirst', entry('yFirst', CoreAddressChain.receiving, 2)]
      ]
    )

    const funded = await service.fundedAddresses(wallet, XPUB)

    expect(funded.map(address => address.address)).toEqual(['yFirst', 'ySecond'])
  })

  it('does not offer an output whose address the account does not derive', async () => {
    withSpendable(
      [utxo('yRecv', 100_000n), utxo('yStranger', 700_000n)],
      [['yRecv', entry('yRecv', CoreAddressChain.receiving, 0)]]
    )

    const funded = await service.fundedAddresses(wallet, XPUB)

    expect(funded.map(address => address.address)).toEqual(['yRecv'])
  })
})
