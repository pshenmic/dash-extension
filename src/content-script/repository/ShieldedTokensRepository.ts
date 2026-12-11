import { StorageAdapter } from '../storage/storageAdapter'
import { RepositoryScope } from '../../types/RepositoryScope'

/**
 * Which token pools this wallet has used.
 *
 * A shielded balance is read per token, and nothing on the network lists the
 * pools a wallet holds notes in: notes live in the pool of one token, and
 * finding them means asking that pool. So the wallet remembers the tokens it
 * shielded, transferred or unshielded, and that is the list it can offer
 * without being told what to look for.
 *
 * It is a record of what this wallet did, not a statement of what it holds:
 * tokens somebody else sent into its pool are not in here until the caller
 * names them, and a token whose balance has gone to zero stays.
 */
export class ShieldedTokensRepository {
  storageAdapter: StorageAdapter
  scope?: RepositoryScope

  constructor (storageAdapter: StorageAdapter, scope?: RepositoryScope) {
    this.storageAdapter = storageAdapter
    this.scope = scope
  }

  forScope (scope: RepositoryScope): ShieldedTokensRepository {
    return new ShieldedTokensRepository(this.storageAdapter, scope)
  }

  private async getStorageKey (): Promise<string> {
    if (this.scope != null) {
      return `shieldedTokens_${this.scope.network}_${this.scope.walletId}`
    }

    const network = await this.storageAdapter.get('network') as string
    const walletId = await this.storageAdapter.get('currentWalletId') as string | null

    if (walletId == null) {
      throw new Error('Wallet is not chosen')
    }

    return `shieldedTokens_${network}_${walletId}`
  }

  async getAll (): Promise<string[]> {
    const storageKey = await this.getStorageKey()

    return (await this.storageAdapter.get(storageKey) ?? []) as string[]
  }

  // Called after an action on a token pool lands. Writing the same token twice
  // changes nothing, so callers need not check first.
  async remember (tokenId: string): Promise<void> {
    const storageKey = await this.getStorageKey()
    // Only private extension handlers write this list; all writers therefore
    // share the extension origin's lock manager, unlike page-side queues.
    await navigator.locks.request(storageKey, async () => {
      const tokenIds = (await this.storageAdapter.get(storageKey) ?? []) as string[]
      if (!tokenIds.includes(tokenId)) {
        await this.storageAdapter.set(storageKey, [...tokenIds, tokenId])
      }
    })
  }
}
