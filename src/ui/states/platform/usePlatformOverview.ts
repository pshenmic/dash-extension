import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAsyncState, useInfiniteTransactions, usePlatformExplorerClient, type InfiniteTransactionsState } from '../../hooks'
import { createIdentitySource } from '../transactions/sources/identitySource'
import { mergeSources } from '../transactions/sources/mergeSources'
import { transactionsSourceKey, type TransactionsSource } from '../transactions/types'
import type { Identity, NetworkType } from '../../../types'
import type { GetShieldedTokenSyncStateResponse } from '../../../types/messages/response/GetShieldedTokenSyncStateResponse'
import { collectPlatformTokens, type IdentityTokens, type PlatformToken } from './platformTokens'
import { promisePool } from '../../../utils/promisePool'

export const OVERVIEW_PREVIEW_LIMIT = 3

export interface UsePlatformOverviewResult {
  operations: InfiniteTransactionsState
  tokens: PlatformToken[]
  tokensLoading: boolean
  tokensPending: boolean
  tokensIncomplete: boolean
  reloadTokens: () => void
  reload: () => void
}

export function usePlatformOverview (identities: Identity[], network: NetworkType, shielded: GetShieldedTokenSyncStateResponse | null): UsePlatformOverviewResult {
  const platformExplorerClient = usePlatformExplorerClient()
  const [state, execute, , reset] = useAsyncState<IdentityTokens[]>(null, { initialLoading: identities.length > 0 })
  const [reloadCount, setReloadCount] = useState(0)

  const identifiers = [...new Set(identities.map(identity => identity.identifier))].join(',')

  const source = useMemo((): TransactionsSource | null => {
    if (identifiers === '') return null

    const key = transactionsSourceKey({
      scope: 'platform',
      identityId: null,
      network,
      walletId: null,
      identifiers: identifiers.split(','),
      reloadCount
    })
    const sources = identifiers.split(',').map(identifier => createIdentitySource({
      client: platformExplorerClient,
      identifier,
      network,
      pageSize: OVERVIEW_PREVIEW_LIMIT
    }))

    return { ...mergeSources(key, sources, OVERVIEW_PREVIEW_LIMIT), key }
  }, [platformExplorerClient, identifiers, network, reloadCount])

  const operations = useInfiniteTransactions(source)

  const loadTokens = useCallback((keepData: boolean = false): void => {
    if (identifiers === '') {
      reset()
      return
    }
    const tasks = identifiers.split(',').map(identityId => async () => ({
      identityId,
      tokens: await platformExplorerClient.fetchAllTokens(identityId, network).catch(() => null)
    }))
    void execute(async () => await promisePool(tasks, 4), { keepData })
  }, [platformExplorerClient, identifiers, network, execute, reset])

  useEffect(() => { loadTokens() }, [loadTokens])
  const { rows, incomplete } = useMemo(() => collectPlatformTokens(state.data ?? [], shielded?.snapshots ?? [], shielded?.tokenIds), [state.data, shielded])
  const reloadTokens = useCallback((): void => loadTokens(true), [loadTokens])

  const reload = useCallback((): void => {
    setReloadCount(previous => previous + 1)
    reloadTokens()
  }, [reloadTokens])

  const tokensPending = identifiers !== '' && state.data == null && state.error == null
  return { operations, tokens: rows, tokensLoading: state.loading, tokensPending, tokensIncomplete: incomplete || state.error != null, reloadTokens, reload }
}
