import { useEffect, useRef, useState } from 'react'
import { useShieldedTokenBalances } from '../../../hooks'
import { parseDashAmount } from '../../../../utils'
import type { RepositoryScope } from '../../../../types'
import type { SelectableToken } from '../../../components/controls'
import type { TransferApi } from '../transferApi'

type TokenEstimate = Awaited<ReturnType<TransferApi['estimateShieldedTokenTransfer']>>

interface EstimateState {
  key: string
  estimate?: TokenEstimate
  error?: string
}

const errorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error)

export function useShieldedTokenSource (api: TransferApi, scope: RepositoryScope | null, tokenId: string | null, typedAmount: string): {
  tokens: SelectableToken[]
  isLoading: boolean
  hasLoaded: boolean
  load: (password: string, tokenId: string) => Promise<string | null>
  maximum: TokenEstimate | null
  fee: bigint | null
  error: string | null
  retryEstimate: () => void
} {
  const [maximumState, setMaximum] = useState<EstimateState | null>(null)
  const [feeState, setFee] = useState<EstimateState | null>(null)
  const [revision, setRevision] = useState(0)
  const passwordRef = useRef<string | null>(null)
  const { data: saved, isLoading, load } = useShieldedTokenBalances(scope, {
    onLoaded: password => {
      passwordRef.current = password
      setRevision(value => value + 1)
    }
  })
  const data = saved?.snapshots
  const scopeKey = scope != null ? `${scope.network}:${scope.walletId}` : null
  const password = scope != null ? passwordRef.current : null
  const token = data?.find(item => item.identifier === tokenId)
  const amount = token != null ? parseDashAmount(typedAmount, token.decimals) : null
  const key = tokenId != null && password != null ? `${tokenId}:${revision}` : null
  const maximum = key != null && maximumState?.key === key ? maximumState.estimate ?? null : null
  const amountKey = key != null && amount != null && amount > 0n && maximum != null && amount <= maximum.maxAmount
    ? `${key}:${amount}`
    : null

  useEffect(() => () => { passwordRef.current = null }, [scopeKey])

  useEffect(() => {
    if (key == null || tokenId == null || password == null) return
    let active = true
    api.estimateShieldedTokenTransfer(tokenId, password)
      .then(estimate => { if (active) setMaximum({ key, estimate }) })
      .catch(error => { if (active) setMaximum({ key, error: errorMessage(error) }) })
    return () => { active = false }
  }, [api, key, tokenId, password])

  useEffect(() => {
    if (amountKey == null || tokenId == null || password == null || amount == null || amount === maximum?.maxAmount) return
    let active = true
    const timer = window.setTimeout(() => {
      api.estimateShieldedTokenTransfer(tokenId, password, amount)
        .then(estimate => { if (active) setFee({ key: amountKey, estimate }) })
        .catch(error => { if (active) setFee({ key: amountKey, error: errorMessage(error) }) })
    }, 350)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [api, amountKey, tokenId, password, amount, maximum])

  const priced = amountKey != null && feeState?.key === amountKey ? feeState : null
  return {
    tokens: data ?? [],
    isLoading,
    hasLoaded: data != null,
    load,
    maximum,
    fee: amountKey != null && maximum != null && amount === maximum.maxAmount ? maximum.fee : priced?.estimate?.fee ?? null,
    error: (key != null && maximumState?.key === key ? maximumState.error : undefined) ?? priced?.error ?? null,
    retryEstimate: () => setRevision(value => value + 1)
  }
}
