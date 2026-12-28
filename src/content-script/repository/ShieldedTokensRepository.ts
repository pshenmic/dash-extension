import { IdentifierWASM } from 'pshenmic-dpp'
import { StorageAdapter } from '../storage/storageAdapter'
import type { NetworkType, RepositoryScope } from '../../types'
import type { ShieldedTokenBalancesStore, ShieldedTokenEntry, ShieldedTokenSnapshot } from '../../types/ShieldedTokens'
import { getShieldedTokenStorageKeys } from '../../utils'

// Match the base58 IDs returned by Explorer.
const tokenIdBase58 = (id: string): string => new IdentifierWASM(id).base58()

// Stores known token pools per wallet and their last balances per account.
export class ShieldedTokensRepository {
  private static lastUpdate = 0
  storageAdapter: StorageAdapter
  scope?: RepositoryScope

  constructor (storageAdapter: StorageAdapter, scope?: RepositoryScope) {
    this.storageAdapter = storageAdapter
    this.scope = scope
  }

  forScope (scope: RepositoryScope): ShieldedTokensRepository {
    return new ShieldedTokensRepository(this.storageAdapter, scope)
  }

  private async getScope (): Promise<RepositoryScope> {
    if (this.scope != null) return this.scope

    const network = await this.storageAdapter.get('network') as NetworkType
    const walletId = await this.storageAdapter.get('currentWalletId') as string | null

    if (walletId == null) {
      throw new Error('No wallet is chosen')
    }

    return { network, walletId }
  }

  // Wallet removal covers both networks under the same lock as token writes.
  async withWalletLock<T> (walletId: string, callback: () => Promise<T>): Promise<T> {
    return await navigator.locks.request(`shieldedTokens_${walletId}`, callback)
  }

  async getAll (): Promise<string[]> {
    const { ids } = getShieldedTokenStorageKeys(await this.getScope())

    return await this.readIds(ids)
  }

  private async readIds (key: string): Promise<string[]> {
    const ids = (await this.storageAdapter.get(key) ?? []) as string[]
    return [...new Set(ids.map(tokenIdBase58))]
  }

  private async readAccounts (key: string): Promise<ShieldedTokenBalancesStore> {
    return (await this.storageAdapter.get(key) ?? {}) as ShieldedTokenBalancesStore
  }

  async clear (): Promise<void> {
    const keys = getShieldedTokenStorageKeys(await this.getScope())
    await this.storageAdapter.remove(keys.balances)
    await this.storageAdapter.remove(keys.ids)
  }

  async getSyncState (account: number): Promise<{ tokenIds: string[], snapshots: ShieldedTokenSnapshot[] }> {
    const keys = getShieldedTokenStorageKeys(await this.getScope())
    const tokenIds = await this.readIds(keys.ids)
    const saved = new Set(tokenIds)
    const accounts = await this.readAccounts(keys.balances)
    const entries = accounts[account] ?? []
    const snapshots = entries.filter((token): token is ShieldedTokenSnapshot => saved.has(token.identifier) && 'balance' in token)

    return { tokenIds, snapshots }
  }

  // Order scans and transfers started in the same millisecond across scoped repositories.
  nextUpdateTime (): number {
    ShieldedTokensRepository.lastUpdate = Math.max(Date.now(), ShieldedTokensRepository.lastUpdate + 1)
    return ShieldedTokensRepository.lastUpdate
  }

  // A confirmed transfer makes the previous amount unreliable until the next check.
  async recordConfirmedTransfer (tokenId: string, account = 0): Promise<void> {
    await this.update(account, [{ identifier: tokenIdBase58(tokenId), updatedAt: this.nextUpdateTime() }])
  }

  async saveBalances (account: number, snapshots: ShieldedTokenSnapshot[]): Promise<ShieldedTokenSnapshot[]> {
    const normalized = snapshots.map(token => ({ ...token, identifier: tokenIdBase58(token.identifier) }))
    await this.update(account, normalized)
    return normalized
  }

  private async update (account: number, entries: ShieldedTokenEntry[]): Promise<void> {
    const scope = await this.getScope()
    const keys = getShieldedTokenStorageKeys(scope)

    await this.withWalletLock(scope.walletId, async () => {
      // The wallet may have been removed while the pool was being checked.
      if (await this.storageAdapter.get(`wallet_${scope.network}_${scope.walletId}`) == null) {
        throw new Error('This wallet has been removed.')
      }

      const tokenIds = await this.readIds(keys.ids)
      const saved = new Set(tokenIds)
      const accounts = await this.readAccounts(keys.balances)
      const previous = accounts[account] ?? []
      const balances = new Map(previous.map(token => [token.identifier, token]))

      for (const token of entries) {
        const current = balances.get(token.identifier)
        if ('balance' in token && current != null && current.updatedAt >= token.updatedAt) {
          throw new Error('Refresh again. A shielded token changed during the check.')
        }
        saved.add(token.identifier)
        balances.set(token.identifier, token)
      }

      await this.storageAdapter.set(keys.balances, { ...accounts, [account]: [...balances.values()] })
      if (saved.size !== tokenIds.length) await this.storageAdapter.set(keys.ids, [...saved])
    })
  }
}
