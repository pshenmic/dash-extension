import { useCallback, useEffect, useRef, useState } from 'react'
import type { RepositoryScope } from '../../types'
import type { GetShieldedTokenSyncStateResponse } from '../../types/messages/response/GetShieldedTokenSyncStateResponse'
import { onShieldedTokensChange } from '../utils/shieldedSync'
import { useAsyncState } from './useAsyncState'
import { useExtensionAPI } from './useExtensionAPI'

interface TokenBalanceOptions {
  restoreSaved?: boolean
  onLoaded?: (password: string) => void
}

export function useShieldedTokenBalances (scope: RepositoryScope | null, { restoreSaved = false, onLoaded }: TokenBalanceOptions = {}): {
  data: GetShieldedTokenSyncStateResponse | null
  isLoading: boolean
  restoreError: boolean
  reloadSaved: () => void
  load: (password: string, explicitId: string) => Promise<string | null>
} {
  const api = useExtensionAPI()
  const [result, execute, setData, reset] = useAsyncState<{ key: string, state: GetShieldedTokenSyncStateResponse }>(
    null, { initialLoading: restoreSaved && scope != null }
  )
  const walletId = scope?.walletId
  const network = scope?.network
  const scopeKey = scope != null ? `${scope.network}:${scope.walletId}` : null
  const saved = result.data?.key === scopeKey ? result.data.state : null
  // A pending or failed local read may follow a confirmed transfer.
  const data = saved != null && (result.loading || result.error != null)
    ? { tokenIds: saved.tokenIds, snapshots: [] }
    : saved
  const [isLoading, setIsLoading] = useState(false)
  const loadRequest = useRef(0)

  const reloadSaved = useCallback((): void => {
    if (!restoreSaved || walletId == null || network == null || scopeKey == null) return
    void execute(async () => ({
      key: scopeKey,
      state: await api.getShieldedTokenSyncState({ walletId, network })
    }), { keepData: true })
  }, [api, execute, restoreSaved, walletId, network, scopeKey])

  useEffect(() => {
    reset()
    setIsLoading(false)
    const unsubscribe = restoreSaved && walletId != null && network != null
      ? onShieldedTokensChange({ walletId, network }, reloadSaved)
      : undefined
    reloadSaved()

    return () => {
      loadRequest.current += 1
      unsubscribe?.()
    }
  }, [reset, reloadSaved, restoreSaved, walletId, network])

  const load = async (password: string, explicitId: string): Promise<string | null> => {
    if (scope == null || scopeKey == null) return 'Select a wallet to check shielded token balances.'

    const request = ++loadRequest.current
    const isCurrent = (): boolean => request === loadRequest.current

    setIsLoading(true)
    try {
      if (!(await api.checkPassword(password)).success) return 'Invalid password'
      if (!isCurrent()) return null

      const adding = explicitId !== ''
      const { balances, snapshots = [] } = await api.getShieldedTokenBalances(password, adding ? [explicitId] : undefined, undefined, adding, scope)
      if (!isCurrent()) return null
      if (snapshots.length !== balances.length) return 'Reload the extension to update shielded token balances.'

      if (adding && snapshots.length === 0) return 'Check the token ID and try adding it again.'

      if (restoreSaved) {
        // The dashboard includes any other pools updated during this scan.
        reloadSaved()
      } else {
        // Send only offers balances checked with the password in this session.
        const previous = adding ? data?.snapshots ?? [] : []
        const updated = new Map(previous.map(token => [token.identifier, token]))
        for (const token of snapshots) updated.set(token.identifier, token)
        setData({ key: scopeKey, state: { tokenIds: [...updated.keys()], snapshots: [...updated.values()] } })
      }

      onLoaded?.(password)
      return null
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    } finally {
      if (isCurrent()) setIsLoading(false)
    }
  }

  return { data, isLoading: isLoading || result.loading, restoreError: result.error != null, reloadSaved, load }
}
