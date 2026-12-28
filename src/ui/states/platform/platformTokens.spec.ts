import { ext } from '../../../platform'
import { onShieldedTokensChange } from '../../utils/shieldedSync'
import { collectPlatformTokens } from './platformTokens'
import type { ShieldedTokenSnapshot } from '../../../types/ShieldedTokens'

jest.mock('../../../platform', () => ({
  ext: { storage: { local: { onChanged: { addListener: jest.fn(), removeListener: jest.fn() } } } }
}))

const token = (identifier: string, balance: string, decimals = 2): ShieldedTokenSnapshot => ({ updatedAt: 123, identifier, balance, decimals, localizations: {} })

describe('Platform token balances', () => {
  it('reloads only for changes to this wallet and network and unsubscribes on close', () => {
    const reload = jest.fn()
    const unsubscribe = onShieldedTokensChange({ network: 'testnet', walletId: 'wallet1' }, reload)
    const changes = ext.storage.local.onChanged
    const [notify] = jest.mocked(changes.addListener).mock.calls[0]

    notify({ shieldedTokens_mainnet_wallet1: {}, shieldedTokenBalances_testnet_wallet2: {} })
    expect(reload).not.toHaveBeenCalled()
    notify({ shieldedTokens_testnet_wallet1: {} })
    notify({ shieldedTokenBalances_testnet_wallet1: {} })
    expect(reload).toHaveBeenCalledTimes(2)
    unsubscribe()
    expect(changes.removeListener).toHaveBeenCalledWith(notify)
  })

  it('sums base units exactly once per holder and separates tokens with the same name', () => {
    const { rows, incomplete } = collectPlatformTokens([
      { identityId: 'A', tokens: [token('one', '9007199254740993'), token('one', '9007199254740993')] },
      { identityId: 'B', tokens: [token('one', '20'), token('two', '50')] }
    ], [token('one', '3'), token('three', '8')])
    expect(incomplete).toBe(false)
    expect(rows.map(row => row.total)).toEqual([9007199254741016n, 50n, 8n])
    expect([...rows[0].holders.keys()]).toEqual(['A', 'B'])
    expect(rows[0].shielded).toBe(3n)
    expect(rows[2].holders.size).toBe(0)
  })

  it('keeps a saved token at zero and omits empty identity balances', () => {
    const zero = collectPlatformTokens([], [token('empty', '0')]).rows
    expect(zero).toHaveLength(1)
    expect(zero[0]).toMatchObject({ total: 0n, shielded: 0n, checkedAt: 123 })
    const { rows } = collectPlatformTokens([{ identityId: 'A', tokens: [token('one', '0')] }], [token('one', '9')])
    expect(rows[0].holders.size).toBe(0)
    expect(rows[0].total).toBe(9n)
  })

  it('displays saved IDs without inventing a zero or a partial total', () => {
    const { rows } = collectPlatformTokens([
      { identityId: 'A', tokens: [token('mixed', '42'), token('known', '6')] }
    ], [token('known', '0')], ['mixed', 'known', 'old', 'old'])
    expect(rows.map(row => row.token.identifier)).toEqual(['mixed', 'known', 'old'])
    expect(rows[0].holders.get('A')).toBe(42n)
    expect(rows[0]).toMatchObject({ total: null, shielded: null })
    expect(rows[1]).toMatchObject({ total: 6n, shielded: 0n })
    expect(rows[2]).toMatchObject({ total: null, shielded: null })
  })

  it('marks missing, malformed or inconsistent amounts as partial', () => {
    for (const tokens of [null, [token('one', 'bad')], [token('one', '7', 3)]]) {
      const result = collectPlatformTokens([{ identityId: 'A', tokens: [token('one', '4')] }, { identityId: 'B', tokens }], [])
      expect(result.incomplete).toBe(true)
      expect(result.rows[0].total).toBe(4n)
    }
  })
})
