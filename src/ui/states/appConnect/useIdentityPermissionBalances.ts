import { useEffect, useState } from 'react'
import { useHideBalance, usePlatformExplorerClient } from '../../hooks'
import { promisePool } from '../../../utils/promisePool'
import type { NetworkType } from '../../../types'

const IDENTITY_BALANCE_TIMEOUT_MS = 10_000

export function useIdentityPermissionBalances (identities: string[], network: NetworkType | null): ReadonlyMap<string, bigint> | undefined {
  const explorer = usePlatformExplorerClient()
  const { hideBalance } = useHideBalance(true)
  const [identityBalances, setIdentityBalances] = useState<ReadonlyMap<string, bigint>>()
  const identityKey = identities.join(',')

  useEffect(() => {
    setIdentityBalances(undefined)
    if (hideBalance || network == null || identityKey === '') return

    let active = true
    const tasks = identityKey.split(',').map(id => async () => {
      if (!active) return
      const identity = await explorer.fetchIdentity(id, network, AbortSignal.timeout(IDENTITY_BALANCE_TIMEOUT_MS)).catch(() => null)
      const balance = identity?.balance
      if (!active || typeof balance !== 'string' || !/^\d+$/.test(balance)) return

      setIdentityBalances(current => new Map(current).set(id, BigInt(balance)))
    })
    void promisePool(tasks, 4)
    return () => { active = false }
  }, [explorer, hideBalance, identityKey, network])

  return hideBalance ? undefined : identityBalances
}
