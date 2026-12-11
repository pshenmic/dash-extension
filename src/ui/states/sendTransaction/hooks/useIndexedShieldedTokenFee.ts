import { useEffect, useState } from 'react'
import { usePlatformExplorerClient } from '../../../hooks'
import { PLATFORM_DASH_DECIMALS, wait } from '../../../../utils'
import type { NetworkType } from '../../../../types'
import type { PlatformExplorerClient } from '../../../../types/PlatformExplorerClient'
import type { TransferFee } from './useTransferFee'

const RETRY_DELAYS_MS = [0, 1500, 2500, 4000, 6000]

export async function pollShieldedTokenFee (client: Pick<PlatformExplorerClient, 'fetchTransaction'>, hash: string, network: NetworkType, signal: AbortSignal): Promise<bigint | null> {
  for (const delay of RETRY_DELAYS_MS) {
    if (signal.aborted) break
    if (delay > 0) await wait(delay)
    if (signal.aborted) break

    const transaction = await client.fetchTransaction(hash, network, AbortSignal.any([signal, AbortSignal.timeout(4000)])).catch(() => null)
    if (signal.aborted) break
    const gasUsed = transaction?.gasUsed
    if (transaction?.status !== 'SUCCESS' || gasUsed == null) continue
    if (typeof gasUsed === 'number' && Number.isSafeInteger(gasUsed) && gasUsed >= 0) return BigInt(gasUsed)
    if (typeof gasUsed === 'string' && /^\d+$/.test(gasUsed)) return BigInt(gasUsed)
  }

  return null
}

export function useIndexedShieldedTokenFee (hash: string | null, network: NetworkType): TransferFee | null {
  const client = usePlatformExplorerClient()
  const [indexed, setIndexed] = useState<{ key: string, amount: bigint } | null>(null)
  const key = hash != null ? `${network}:${hash}` : null

  useEffect(() => {
    if (hash == null || key == null) return

    const controller = new AbortController()
    void pollShieldedTokenFee(client, hash, network, controller.signal).then(amount => {
      if (!controller.signal.aborted && amount != null) setIndexed({ key, amount })
    })

    return () => controller.abort()
  }, [client, hash, key, network])

  return indexed != null && indexed.key === key ? { amount: indexed.amount, decimals: PLATFORM_DASH_DECIMALS } : null
}
