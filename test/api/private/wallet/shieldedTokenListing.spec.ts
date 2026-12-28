import type { GetShieldedTokenSyncStateResponse } from '../../../../src/types/messages/response/GetShieldedTokenSyncStateResponse'
import { installWebLocks } from '../../../helpers/webLocks'
import { GetShieldedTokenSyncStateHandler } from '../../../../src/content-script/api/private/wallet/getShieldedTokenSyncState'
import { GetShieldedTokenBalancesHandler } from '../../../../src/content-script/api/private/wallet/getShieldedTokenBalances'
import { EstimateShieldedTokenTransferHandler } from '../../../../src/content-script/api/private/wallet/estimateShieldedTokenTransfer'
import { EstimateShieldTokenHandler } from '../../../../src/content-script/api/private/wallet/estimateShieldToken'
import { ShieldedTokensRepository } from '../../../../src/content-script/repository/ShieldedTokensRepository'
import { MemoryStorageAdapter } from '../../../../src/content-script/storage/memoryStorageAdapter'
import { ShieldedService } from '../../../../src/content-script/services/ShieldedService'
import { computeShieldedTokenFee } from '../../../../src/utils'

const TOKEN_A = 'FeBTYx1tqtQ8bQrC5GyZaSELqdvnbaXdoqfRPsDUn2N6'
const TOKEN_B = '9YxdbQUjJmQsmVPen95HjAU3Esj7tVkWSY2EQWT84ZQP'

// A note of `value` the wallet can spend, as recoverNotes hands them over.
const note = (value: bigint): any => ({ note: { value } })

// What a screen needs before it can offer a shielded token to send: which
// tokens are there, and what moving them will cost.
describe('listing and pricing shielded tokens', () => {
  let storage: MemoryStorageAdapter
  let tokens: ShieldedTokensRepository
  let walletRepository: any
  let sdk: any
  let shielded: ShieldedService

  const event = (method: string, payload: any): any =>
    ({ id: '1', context: 'dash-extension', method, type: 'request', payload })

  let uninstallLocks: () => void
  beforeAll(() => { uninstallLocks = installWebLocks() })
  afterAll(() => { uninstallLocks() })

  beforeEach(async () => {
    jest.clearAllMocks()

    storage = new MemoryStorageAdapter()
    await storage.set('network', 'testnet')
    await storage.set('currentWalletId', 'wallet1')
    // One module-level cache is shared by every MemoryStorageAdapter.
    await storage.set('shieldedTokens_testnet_wallet1', [])
    await storage.set('wallet_testnet_wallet1', { walletId: 'wallet1' })
    await storage.remove('shieldedTokenBalances_testnet_wallet1')

    tokens = new ShieldedTokensRepository(storage)

    walletRepository = {
      getCurrent: jest.fn(async () => ({ walletId: 'wallet1', type: 'seedphrase', network: 'testnet' }))
    }
    sdk = {
      getNetwork: jest.fn(() => 'testnet'),
      utils: { validateIdentifier: jest.fn(() => true) },
      dataContracts: {
        getDataContractByIdentifier: jest.fn(async () => ({
          tokens: [{
            position: 0,
            tokenConfiguration: {
              hasShieldedPool: true,
              conventions: { decimals: 2, localizations: { en: { singularForm: 'Orbit', pluralForm: 'Orbits', shouldCapitalize: true } } }
            }
          }]
        }))
      },
      tokens: { getTokenContractInfo: jest.fn(async () => ({ dataContractId: { base58: () => 'contract' }, tokenContractPosition: 0 })) }
    }

    shielded = new ShieldedService(storage as any, sdk)
    jest.spyOn(shielded, 'forNetwork').mockReturnValue(shielded)
    jest.spyOn(shielded, 'deriveSeed').mockReturnValue(new Uint8Array([1, 2, 3]))
  })

  describe('the tokens a wallet has used', () => {
    const handle = async (payload: any = { password: 'test' }): Promise<any> =>
      await new GetShieldedTokenBalancesHandler(walletRepository, tokens, sdk, shielded)
        .handle(event('GET_SHIELDED_TOKEN_BALANCES', payload))

    it('answers for the remembered tokens when the caller names none', async () => {
      await tokens.recordConfirmedTransfer(TOKEN_A)
      await tokens.recordConfirmedTransfer(TOKEN_B)

      const balance = jest.spyOn(shielded, 'tokenPoolBalance')
        .mockResolvedValueOnce({ balance: 250n, spendableNotes: 2 })
        .mockResolvedValueOnce({ balance: 0n, spendableNotes: 0 })

      const { balances } = await handle()

      expect(balance).toHaveBeenCalledTimes(2)
      expect(balances).toEqual([
        { tokenId: TOKEN_A, balance: '250', spendableNotes: 2 },
        // An empty pool is reported too: a list showing what the wallet has
        // used would otherwise lose a token the moment it is emptied.
        { tokenId: TOKEN_B, balance: '0', spendableNotes: 0 }
      ])
    })

    it('answers for the tokens the caller names instead', async () => {
      await tokens.recordConfirmedTransfer(TOKEN_A)

      jest.spyOn(shielded, 'tokenPoolBalance').mockResolvedValue({ balance: 7n, spendableNotes: 1 })

      const { balances } = await handle({ password: 'test', tokenIds: [TOKEN_B] })

      expect(balances).toEqual([{ tokenId: TOKEN_B, balance: '7', spendableNotes: 1 }])
    })

    it('reads nothing when the wallet has used no token pool', async () => {
      const balance = jest.spyOn(shielded, 'tokenPoolBalance')

      expect(await handle()).toEqual({ balances: [] })
      expect(balance).not.toHaveBeenCalled()
    })

    it('refuses a wallet with no seed to read notes with', async () => {
      walletRepository.getCurrent.mockResolvedValue({ walletId: 'wallet1', type: 'keystore', network: 'testnet' })

      await expect(handle()).rejects.toThrow('seedphrase wallet')
    })

    it('needs the password, and takes only identifiers', () => {
      const handler = new GetShieldedTokenBalancesHandler(walletRepository, tokens, sdk, shielded)

      expect(handler.validatePayload({ password: '' })).toMatch(/Password/)
      sdk.utils.validateIdentifier.mockReturnValue(false)
      expect(handler.validatePayload({ password: 'test', tokenIds: ['nope'] })).toMatch(/token identifiers/)
    })
  })

  describe('custom tokens', () => {
    const handle = async (payload: any): Promise<any> =>
      await new GetShieldedTokenBalancesHandler(walletRepository, tokens, sdk, shielded)
        .handle(event('GET_SHIELDED_TOKEN_BALANCES', payload))

    it('is kept with remember and listed next time without tokenIds, even at zero', async () => {
      jest.spyOn(shielded, 'tokenPoolBalance').mockResolvedValue({ balance: 0n, spendableNotes: 0 })

      await handle({ password: 'test', tokenIds: [TOKEN_B], remember: true, network: 'testnet', walletId: 'wallet1' })
      const { balances } = await handle({ password: 'test' })

      expect(sdk.tokens.getTokenContractInfo).toHaveBeenCalledWith(TOKEN_B)
      expect(balances).toEqual([{ tokenId: TOKEN_B, balance: '0', spendableNotes: 0 }])
    })

    const scope = { network: 'testnet', walletId: 'wallet1' } as const
    const readSaved = async (account = 0): Promise<GetShieldedTokenSyncStateResponse> =>
      await new GetShieldedTokenSyncStateHandler(walletRepository, new ShieldedTokensRepository(storage))
        .handle(event('GET_SHIELDED_TOKEN_SYNC_STATE', { ...scope, account }))

    it('restores verified token metadata and a zero balance locally after reopening', async () => {
      const scan = jest.spyOn(shielded, 'tokenPoolBalance').mockResolvedValue({ balance: 0n, spendableNotes: 0 })
      const add = { ...scope, password: 'test', tokenIds: [TOKEN_A], remember: true }
      await handle(add)
      await handle(add)
      jest.clearAllMocks()

      const saved = await readSaved()
      expect(saved.tokenIds).toEqual([TOKEN_A])
      expect(saved.snapshots).toEqual([{
        identifier: TOKEN_A,
        balance: '0',
        decimals: 2,
        updatedAt: expect.any(Number),
        localizations: { en: { singularForm: 'Orbit', pluralForm: 'Orbits', shouldCapitalize: true } }
      }])
      expect(scan).not.toHaveBeenCalled()
      expect(shielded.deriveSeed).not.toHaveBeenCalled()
      expect(sdk.tokens.getTokenContractInfo).not.toHaveBeenCalled()
      expect(await readSaved(1)).toEqual({ tokenIds: [TOKEN_A], snapshots: [] })
    })

    it('matches a hex ID to its base58 pool when adding, restoring and invalidating', async () => {
      const hex = '11'.repeat(32)
      const base58 = '29d2S7vB453rNYFdR5Ycwt7y9haRT5fwVwL9zTmBhfV2'
      await storage.set('shieldedTokens_testnet_wallet1', [hex, base58])
      const scan = jest.spyOn(shielded, 'tokenPoolBalance').mockResolvedValue({ balance: 12n, spendableNotes: 1 })
      await handle({ ...scope, password: 'test' })
      expect(scan).toHaveBeenCalledTimes(1)
      const added = await handle({ ...scope, password: 'test', tokenIds: [hex], remember: true })
      expect(added.snapshots[0].identifier).toBe(base58)
      expect(await readSaved()).toEqual({ tokenIds: [base58], snapshots: added.snapshots })
      await tokens.recordConfirmedTransfer(hex)
      expect(await readSaved()).toEqual({ tokenIds: [base58], snapshots: [] })
    })

    it('restores older IDs, keeps the last successful balance on failure and invalidates it after a transfer', async () => {
      await storage.set('shieldedTokens_testnet_wallet1', [TOKEN_A])
      expect(await readSaved()).toEqual({ tokenIds: [TOKEN_A], snapshots: [] })
      const scan = jest.spyOn(shielded, 'tokenPoolBalance').mockResolvedValue({ balance: 1234567890123456789n, spendableNotes: 2 })
      await handle({ ...scope, password: 'test' })
      const saved = await readSaved()
      expect(saved.snapshots[0].balance).toBe('1234567890123456789')
      scan.mockRejectedValueOnce(new Error('Network offline'))
      await expect(handle({ ...scope, password: 'test' })).rejects.toThrow('Network offline')
      expect(await readSaved()).toEqual(saved)
      await tokens.recordConfirmedTransfer(TOKEN_A, 1)
      expect(await readSaved()).toEqual(saved)
      await tokens.recordConfirmedTransfer(TOKEN_A)
      expect(await readSaved()).toEqual({ tokenIds: [TOKEN_A], snapshots: [] })
      const stale = { ...saved.snapshots[0], updatedAt: saved.snapshots[0].updatedAt - 1 }
      await expect(tokens.saveBalances(0, [stale])).rejects.toThrow('Refresh again')
      expect(await readSaved()).toEqual({ tokenIds: [TOKEN_A], snapshots: [] })
    })

    it('rejects a scan invalidated by a transfer in the same millisecond', async () => {
      const now = jest.spyOn(Date, 'now').mockReturnValue(Date.now())
      jest.spyOn(shielded, 'tokenPoolBalance').mockImplementationOnce(async () => {
        await tokens.recordConfirmedTransfer(TOKEN_A)
        return { balance: 50n, spendableNotes: 1 }
      }).mockResolvedValue({ balance: 10n, spendableNotes: 1 })
      try {
        await expect(handle({ ...scope, password: 'test', tokenIds: [TOKEN_A], remember: true })).rejects.toThrow('Refresh again')
        expect(await readSaved()).toEqual({ tokenIds: [TOKEN_A], snapshots: [] })
        await handle({ ...scope, password: 'test' })
        expect((await readSaved()).snapshots[0].balance).toBe('10')
      } finally {
        now.mockRestore()
      }
    })

    it('rejects a token without a shielded pool before recording it', async () => {
      sdk.dataContracts.getDataContractByIdentifier.mockResolvedValueOnce({
        tokens: [{ position: 0, tokenConfiguration: { hasShieldedPool: false, conventions: { decimals: 2, localizations: {} } } }]
      })
      const scan = jest.spyOn(shielded, 'tokenPoolBalance')
      await expect(handle({ ...scope, password: 'test', tokenIds: [TOKEN_A], remember: true })).rejects.toThrow('no shielded pool')
      expect(scan).not.toHaveBeenCalled()
      expect(await readSaved()).toEqual({ tokenIds: [], snapshots: [] })
    })

    it.each([-1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects account %s on both saved and live reads', account => {
      const saved = new GetShieldedTokenSyncStateHandler(walletRepository, tokens)
      const live = new GetShieldedTokenBalancesHandler(walletRepository, tokens, sdk, shielded)
      expect(saved.validatePayload({ ...scope, account })).toMatch(/Account/)
      expect(live.validatePayload({ ...scope, account, password: 'test' })).toMatch(/Account/)
    })

    it('rejects missing, invalid and stale scopes on a local read', async () => {
      const handler = new GetShieldedTokenSyncStateHandler(walletRepository, tokens)
      expect(handler.validatePayload(scope)).toBeNull()
      expect(handler.validatePayload({ ...scope, account: -1 })).toMatch(/Account/)
      expect(handler.validatePayload({ ...scope, walletId: '' })).toMatch(/walletId/)
      expect(handler.validatePayload({} as any)).toMatch(/Wallet ID/)
      for (const stale of [{ ...scope, walletId: 'wallet2' }, { ...scope, network: 'mainnet' }]) {
        await expect(handler.handle(event('GET_SHIELDED_TOKEN_SYNC_STATE', stale))).rejects.toThrow('wallet or network changed')
      }
    })

    it('is not kept without remember', async () => {
      jest.spyOn(shielded, 'tokenPoolBalance').mockResolvedValue({ balance: 5n, spendableNotes: 1 })

      await handle({ password: 'test', tokenIds: [TOKEN_B] })

      expect(await tokens.getAll()).toEqual([])
      expect(sdk.tokens.getTokenContractInfo).not.toHaveBeenCalled()
    })

    it('finishes looking up and remembering tokens on the network it started on', async () => {
      const getTokenContractInfo = jest.fn(sdk.tokens.getTokenContractInfo.getMockImplementation())
      const isolatedSdk = { ...sdk, getNetwork: () => 'testnet', tokens: { getTokenContractInfo } }
      const isolatedShielded = new ShieldedService(storage, isolatedSdk)
      jest.spyOn(shielded, 'forNetwork').mockReturnValue(isolatedShielded)
      jest.spyOn(isolatedShielded, 'deriveSeed').mockReturnValue(new Uint8Array([1, 2, 3]))
      const empty = { balance: 0n, spendableNotes: 0 }
      jest.spyOn(isolatedShielded, 'tokenPoolBalance').mockResolvedValue(empty).mockImplementationOnce(async () => {
        sdk.getNetwork.mockReturnValue('mainnet')
        await storage.set('network', 'mainnet')
        return empty
      })

      const { balances } = await handle({ password: 'test', tokenIds: [TOKEN_A, TOKEN_B], remember: true })

      expect(shielded.forNetwork).toHaveBeenCalledWith('testnet', true)
      expect(balances.map(({ tokenId }: { tokenId: string }) => tokenId)).toEqual([TOKEN_A, TOKEN_B])
      expect(getTokenContractInfo.mock.calls).toEqual([[TOKEN_A], [TOKEN_B]])
      expect(sdk.tokens.getTokenContractInfo).not.toHaveBeenCalled()
      expect(await tokens.forScope({ network: 'testnet', walletId: 'wallet1' }).getAll()).toEqual([TOKEN_A, TOKEN_B])
      expect(await tokens.forScope({ network: 'mainnet', walletId: 'wallet1' }).getAll()).toEqual([])
    })

    it.each([
      { network: 'testnet', walletId: 'wallet2' },
      { network: 'mainnet', walletId: 'wallet1' }
    ])('refuses to remember a token from a stale wallet scope %o', async scope => {
      const balance = jest.spyOn(shielded, 'tokenPoolBalance')

      await expect(handle({ password: 'test', tokenIds: [TOKEN_B], remember: true, ...scope }))
        .rejects.toThrow('The wallet or network changed')

      expect(sdk.tokens.getTokenContractInfo).not.toHaveBeenCalled()
      expect(balance).not.toHaveBeenCalled()
      expect(await tokens.getAll()).toEqual([])
    })

    it('is not kept when no such token exists', async () => {
      sdk.tokens.getTokenContractInfo.mockRejectedValueOnce(new Error('ContractInfo not found'))
      const balance = jest.spyOn(shielded, 'tokenPoolBalance')

      await expect(handle({ password: 'test', tokenIds: [TOKEN_B], remember: true })).rejects.toThrow('ContractInfo not found')

      expect(balance).not.toHaveBeenCalled()
      expect(await tokens.getAll()).toEqual([])
    })

    it('needs the tokens to keep', () => {
      const handler = new GetShieldedTokenBalancesHandler(walletRepository, tokens, sdk, shielded)

      expect(handler.validatePayload({ password: 'test', remember: true })).toMatch(/tokenIds/)
      expect(handler.validatePayload({ password: 'test', tokenIds: [TOKEN_A], remember: 'yes' as any })).toMatch(/boolean/)
      expect(handler.validatePayload({ password: 'test', tokenIds: [TOKEN_A], remember: true })).toBeNull()
      expect(handler.validatePayload({ password: 'test', tokenIds: [TOKEN_A], remember: true, walletId: 'wallet1' })).toMatch(/network/)
    })
  })

  describe('what a shield will cost', () => {
    it('is the token fee at zero notes, whatever the identity or amount', async () => {
      const response = await new EstimateShieldTokenHandler(sdk)
        .handle(event('ESTIMATE_SHIELD_TOKEN', { tokenId: TOKEN_A, identity: 'anyone', amount: '1000' }))

      expect(response).toEqual({ tokenId: TOKEN_A, feeCredits: computeShieldedTokenFee(0).toString() })
    })

    it('covers what a shield cost on testnet', () => {
      expect(computeShieldedTokenFee(0)).toBeGreaterThanOrEqual(119_812_840n)
    })

    it('needs a token identifier', () => {
      sdk.utils.validateIdentifier.mockReturnValueOnce(false)

      expect(new EstimateShieldTokenHandler(sdk).validatePayload({ tokenId: 'nope' })).toMatch(/token identifier/)
    })
  })

  describe('what a transfer will cost', () => {
    const handle = async (payload: any = { tokenId: TOKEN_A, password: 'test' }): Promise<any> =>
      await new EstimateShieldedTokenTransferHandler(walletRepository, sdk, shielded)
        .handle(event('ESTIMATE_SHIELDED_TOKEN_TRANSFER', payload))

    const notes = [note(100n), note(50n), note(25n)]

    beforeEach(() => {
      jest.spyOn(shielded, 'unspentNotes').mockResolvedValue({ allNotes: [], recovered: notes, unspent: notes } as any)
    })

    it('reads the notes of that token pool, not the credit pool', async () => {
      await handle()

      expect(shielded.unspentNotes).toHaveBeenCalledWith(expect.any(Uint8Array), 0, TOKEN_A)
    })

    it('prices the notes the amount would actually spend', async () => {
      // 60 takes the two largest notes: 100 alone is enough, so one is picked.
      const one = await handle({ tokenId: TOKEN_A, password: 'test', amount: '60' })
      const two = await handle({ tokenId: TOKEN_A, password: 'test', amount: '120' })

      expect(one.notesCount).toBe(1)
      expect(two.notesCount).toBe(2)
      expect(one.feeCredits).toBe(computeShieldedTokenFee(1).toString())
      expect(two.feeCredits).toBe(computeShieldedTokenFee(2).toString())
    })

    it('spends the whole balance: the fee comes out of credits, not tokens', async () => {
      const { maxAmount, balance } = await handle()

      expect(balance).toBe('175')
      expect(maxAmount).toBe('175')
    })

    it('prices the largest transfer when no amount is named', async () => {
      const { notesCount, feeCredits } = await handle()

      expect(notesCount).toBe(3)
      expect(feeCredits).toBe(computeShieldedTokenFee(3).toString())
    })

    it('refuses an amount the pool cannot cover', async () => {
      await expect(handle({ tokenId: TOKEN_A, password: 'test', amount: '500' }))
        .rejects.toThrow('Insufficient shielded token balance')
    })

    it('narrows to the source addresses it is given', async () => {
      const narrow = jest.spyOn(shielded, 'filterNotesByAddress').mockReturnValue([note(50n)] as any)

      const { balance } = await handle({ tokenId: TOKEN_A, password: 'test', fromAddresses: ['orchardSource0'] })

      expect(narrow).toHaveBeenCalledWith(notes, ['orchardSource0'], 'testnet')
      expect(balance).toBe('50')
    })

    it('answers zero for an empty pool instead of failing, so Max can show it', async () => {
      jest.spyOn(shielded, 'unspentNotes').mockResolvedValue({ allNotes: [], recovered: [], unspent: [] } as any)

      const response = await handle()

      expect(response).toMatchObject({ balance: '0', maxAmount: '0', notesCount: 0 })
    })

    it('still refuses an amount on an empty pool', async () => {
      jest.spyOn(shielded, 'unspentNotes').mockResolvedValue({ allNotes: [], recovered: [], unspent: [] } as any)

      await expect(handle({ tokenId: TOKEN_A, password: 'test', amount: '1' }))
        .rejects.toThrow('Insufficient shielded token balance')
    })

    it('needs a token and a password', () => {
      const handler = new EstimateShieldedTokenTransferHandler(walletRepository, sdk, shielded)

      expect(handler.validatePayload({ tokenId: TOKEN_A, password: '' })).toMatch(/Password/)
      expect(handler.validatePayload({ tokenId: TOKEN_A, password: 'test', amount: '0' })).toMatch(/positive integer/)
      expect(handler.validatePayload({ tokenId: TOKEN_A, password: 'test', account: Number.MAX_SAFE_INTEGER + 1 })).toMatch(/Account/)
      expect(handler.validatePayload({ tokenId: TOKEN_A, password: 'test' })).toBeNull()
    })
  })
  it('reads history in the wallet scope captured before a selection switch', async () => {
    await tokens.forScope({ network: 'testnet', walletId: 'wallet1' }).recordConfirmedTransfer(TOKEN_A)
    await storage.set('shieldedTokens_testnet_wallet2', [TOKEN_B])
    walletRepository.getCurrent.mockImplementation(async () => {
      await storage.set('currentWalletId', 'wallet2')
      return { walletId: 'wallet1', type: 'seedphrase', network: 'testnet' }
    })
    const balance = jest.spyOn(shielded, 'tokenPoolBalance').mockResolvedValue({ balance: 1n, spendableNotes: 1 })
    const result = await new GetShieldedTokenBalancesHandler(walletRepository, tokens, sdk, shielded)
      .handle(event('GET_SHIELDED_TOKEN_BALANCES', { password: 'test' }))
    expect(result.balances.map(item => item.tokenId)).toEqual([TOKEN_A])
    expect(balance).toHaveBeenCalledWith(expect.any(Uint8Array), 'testnet', 0, TOKEN_A)
  })

  it('does not lose concurrently remembered token IDs', async () => {
    const scoped = tokens.forScope({ network: 'testnet', walletId: 'wallet1' })
    await Promise.all([scoped.recordConfirmedTransfer(TOKEN_A), scoped.recordConfirmedTransfer(TOKEN_B), scoped.recordConfirmedTransfer(TOKEN_A)])
    expect((await scoped.getAll()).sort()).toEqual([TOKEN_A, TOKEN_B].sort())
  })

  it('refuses mismatched-network balance reads before note decryption', async () => {
    sdk.getNetwork.mockReturnValueOnce('mainnet')
    await expect(new GetShieldedTokenBalancesHandler(walletRepository, tokens, sdk, shielded)
      .handle(event('GET_SHIELDED_TOKEN_BALANCES', { password: 'test' }))).rejects.toThrow('requires the SDK on testnet')
    expect(shielded.deriveSeed).not.toHaveBeenCalled()
  })
})
