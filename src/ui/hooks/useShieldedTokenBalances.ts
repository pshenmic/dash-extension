import { useEffect, useRef, useState } from 'react'
import type { RepositoryScope } from '../../types'
import type { SelectableToken } from '../components/controls'
import { assertShieldedTokenNetwork, fetchShieldedTokenDetails } from '../utils/fetchShieldedTokenDetails'
import { useExtensionAPI } from './useExtensionAPI'
import { useSdk } from './useSdk'

export function useShieldedTokenBalances (scope: RepositoryScope | null, onLoaded?: (password: string) => void): {
  data: SelectableToken[] | null
  isLoading: boolean
  load: (password: string, explicitId: string) => Promise<string | null>
} {
  const api = useExtensionAPI()
  const sdk = useSdk()
  const [data, setData] = useState<{ key: string, tokens: SelectableToken[] } | null>(null)
  const scopeKey = scope != null ? `${scope.network}:${scope.walletId}` : null
  const [isLoading, setIsLoading] = useState(false)
  const loadRequest = useRef(0)

  useEffect(() => {
    setData(null)
    setIsLoading(false)
    return () => { loadRequest.current += 1 }
  }, [scopeKey])

  const load = async (password: string, explicitId: string): Promise<string | null> => {
    if (scope == null || scopeKey == null) return 'Select a wallet to check shielded token balances.'

    const request = ++loadRequest.current
    const isCurrent = (): boolean => request === loadRequest.current

    setIsLoading(true)
    try {
      if (!(await api.checkPassword(password)).success) return 'Invalid password'
      if (!isCurrent()) return null
      assertShieldedTokenNetwork(sdk, scope.network)

      if (explicitId !== '') {
        const { hasShieldedPool, decimals, localizations } = await fetchShieldedTokenDetails(sdk, explicitId, scope.network)
        if (!isCurrent()) return null
        if (!hasShieldedPool) return 'This token has no shielded pool.'

        const { balances } = await api.getShieldedTokenBalances(password, [explicitId], undefined, true, scope)
        if (!isCurrent()) return null
        assertShieldedTokenNetwork(sdk, scope.network)
        const pool = balances.find(({ tokenId }) => tokenId === explicitId)
        if (pool == null) return 'No balance could be read for this token. Check the token ID and try again.'

        const token = { identifier: explicitId, balance: pool.balance, decimals, localizations }
        setData(previous => {
          const tokens = previous?.key === scopeKey ? previous.tokens : []
          const updated = tokens.some(({ identifier }) => identifier === explicitId)
            ? tokens.map(item => item.identifier === explicitId ? token : item)
            : [...tokens, token]
          return { key: scopeKey, tokens: updated }
        })
      } else {
        const { balances } = await api.getShieldedTokenBalances(password, undefined, undefined, undefined, scope)
        if (!isCurrent()) return null

        const tokens = await Promise.all(balances.map(async ({ tokenId, balance }): Promise<SelectableToken> => {
          const { decimals, localizations } = await fetchShieldedTokenDetails(sdk, tokenId, scope.network)
          return { identifier: tokenId, balance, decimals, localizations }
        }))
        if (!isCurrent()) return null
        assertShieldedTokenNetwork(sdk, scope.network)

        setData({ key: scopeKey, tokens })
      }

      onLoaded?.(password)
      return null
    } catch (error) {
      return error instanceof Error ? error.message : String(error)
    } finally {
      if (isCurrent()) setIsLoading(false)
    }
  }

  return { data: data?.key === scopeKey ? data.tokens : null, isLoading, load }
}
