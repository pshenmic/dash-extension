import { useRef, useState } from 'react'
import type { RepositoryScope } from '../../../types'
import type { GetShieldedTokenSyncStateResponse } from '../../../types/messages/response/GetShieldedTokenSyncStateResponse'
import { useShieldedTokenBalances, type UseShieldedAddressesResult } from '../../hooks'

export interface PlatformIncoming {
  tokens: GetShieldedTokenSyncStateResponse | null
  busy: boolean
  tokenError: boolean
  reloadSaved: () => void
  load: (password: string, tokenId?: string) => Promise<string | null>
}

// Shared by Tokens and Addresses for the lifetime of this wallet's dashboard.
export function usePlatformIncoming (scope: RepositoryScope | null, shielded: UseShieldedAddressesResult): PlatformIncoming {
  const tokens = useShieldedTokenBalances(scope, { restoreSaved: true })
  const [tokenError, setTokenError] = useState(false)
  const running = useRef(false)
  const busy = tokens.isLoading || shielded.isSyncing || shielded.isGenerating

  const load = async (password: string, tokenId = ''): Promise<string | null> => {
    if (scope == null) return 'Select a wallet to check incoming shielded funds.'
    if (busy || running.current) return 'Wait for the current check to finish.'
    running.current = true
    try {
      const [tokenIssue, addressIssue] = await Promise.all([
        tokens.load(password, tokenId),
        tokenId === '' ? shielded.sync(password) : null
      ])
      if (tokenId === '' && tokenIssue !== 'Invalid password') {
        setTokenError(tokenIssue != null)
      }
      return addressIssue ?? tokenIssue
    } finally {
      running.current = false
    }
  }

  return {
    tokens: tokens.data,
    reloadSaved: tokens.reloadSaved,
    busy,
    load,
    tokenError: tokenError || tokens.restoreError
  }
}
