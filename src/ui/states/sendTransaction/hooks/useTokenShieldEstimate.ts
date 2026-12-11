import { useEffect, useState } from 'react'
import { useSdk } from '../../../hooks'
import { fetchShieldedTokenDetails } from '../../../utils/fetchShieldedTokenDetails'
import type { NetworkType } from '../../../../types'
import type { TransferApi } from '../transferApi'

interface TokenShieldEstimate {
  tokenId: string
  fee: bigint | null
  message?: string
  failed?: boolean
}

export function useTokenShieldEstimate (api: TransferApi, tokenId: string | null, network: NetworkType): {
  fee: bigint | null
  message: string | null
  retry: (() => void) | undefined
} {
  const sdk = useSdk()
  const [estimate, setEstimate] = useState<TokenShieldEstimate | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    if (tokenId == null) {
      setEstimate(null)
      return
    }

    let active = true
    const load = async (): Promise<void> => {
      const { hasShieldedPool } = await fetchShieldedTokenDetails(sdk, tokenId, network)
      if (!active) return
      if (!hasShieldedPool) {
        setEstimate({ tokenId, fee: null, message: 'This token has no shielded pool.' })
        return
      }

      const fee = await api.estimateShieldToken(tokenId)
      if (active) setEstimate({ tokenId, fee })
    }

    load().catch(() => {
      if (active) setEstimate({ tokenId, fee: null, message: 'Could not check the shielded pool or estimate the fee. Try again.', failed: true })
    })
    return () => { active = false }
  }, [api, sdk, tokenId, revision, network])

  const current = tokenId != null && estimate?.tokenId === tokenId ? estimate : null

  return {
    fee: current?.fee ?? null,
    message: tokenId == null ? null : current == null ? 'Checking the shielded pool and estimating the fee...' : current.message ?? null,
    retry: current?.failed === true
      ? () => {
          setEstimate(null)
          setRevision(value => value + 1)
        }
      : undefined
  }
}
