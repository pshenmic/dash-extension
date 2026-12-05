import { useEffect, useRef, useState } from 'react'
import { parseDashAmount } from '../../../../utils'
import type { SelectableToken } from '../../../components/controls'
import type { TransferApi } from '../transferApi'

type TokenEstimate = Awaited<ReturnType<TransferApi['estimateShieldedTokenTransfer']>>

interface EstimateState {
  key: string
  estimate?: TokenEstimate
  error?: string
}

const EMPTY_ESTIMATE: TokenEstimate = { fee: 0n, maxAmount: 0n, balance: 0n }

const errorMessage = (error: unknown): string => error instanceof Error ? error.message : String(error)

export function useShieldedTokenSource (api: TransferApi, enabled: boolean, tokenId: string | null, typedAmount: string): {
  tokens: SelectableToken[]
  isLoading: boolean
  hasLoaded: boolean
  load: (password: string, tokenId: string) => Promise<string | null>
  maximum: TokenEstimate | null
  fee: bigint | null
  error: string | null
  retryEstimate: () => void
} {
  const [session, setSession] = useState<{ tokens: SelectableToken[], explicitIds: string[] } | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [maximumState, setMaximum] = useState<EstimateState | null>(null)
  const [feeState, setFee] = useState<EstimateState | null>(null)
  const [revision, setRevision] = useState(0)
  const passwordRef = useRef<string | null>(null)
  const loadRequest = useRef(0)
  const password = enabled ? passwordRef.current : null
  const token = session?.tokens.find(item => item.identifier === tokenId)
  const amount = token != null ? parseDashAmount(typedAmount, token.decimals) : null
  const isEmpty = token != null && BigInt(token.balance) === 0n
  const key = tokenId != null && password != null && !isEmpty ? `${tokenId}:${revision}` : null
  const maximum = isEmpty ? EMPTY_ESTIMATE : key != null && maximumState?.key === key ? maximumState.estimate ?? null : null
  const amountKey = key != null && amount != null && amount > 0n && maximum != null && amount <= maximum.maxAmount
    ? `${key}:${amount}`
    : null

  useEffect(() => {
    if (!enabled) {
      setSession(null)
      setIsLoading(false)
    }

    return () => {
      passwordRef.current = null
      loadRequest.current += 1
    }
  }, [enabled])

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

  const load = async (password: string, explicitId: string): Promise<string | null> => {
    const request = ++loadRequest.current
    setIsLoading(true)
    try {
      if (!await api.checkPassword(password)) return 'Invalid password'

      const explicitIds = [...new Set([...(session?.explicitIds ?? []), ...(explicitId !== '' ? [explicitId] : [])])]
      const known = await api.listShieldedTokenBalances(password)
      const missing = explicitIds.filter(id => !known.some(token => token.tokenId === id))
      const explicit = missing.length > 0 ? await api.listShieldedTokenBalances(password, missing) : []
      const tokens = await Promise.all([...known, ...explicit].map(async ({ tokenId, balance }): Promise<SelectableToken> => {
        const { decimals, localizations } = await api.shieldedTokenDetails(tokenId)
        return { identifier: tokenId, balance, decimals, localizations }
      }))

      if (request !== loadRequest.current) return null

      passwordRef.current = password
      setSession({ tokens, explicitIds })
      setRevision(value => value + 1)
      return null
    } catch (error) {
      return errorMessage(error)
    } finally {
      if (request === loadRequest.current) setIsLoading(false)
    }
  }

  const priced = amountKey != null && feeState?.key === amountKey ? feeState : null
  return {
    tokens: enabled ? session?.tokens ?? [] : [],
    isLoading,
    hasLoaded: session != null,
    load,
    maximum,
    fee: amountKey != null && maximum != null && amount === maximum.maxAmount ? maximum.fee : priced?.estimate?.fee ?? null,
    error: (key != null && maximumState?.key === key ? maximumState.error : undefined) ?? priced?.error ?? null,
    retryEstimate: () => setRevision(value => value + 1)
  }
}
