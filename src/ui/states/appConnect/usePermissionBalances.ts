import { useEffect, useState } from 'react'
import { useAsyncState, useExtensionAPI, usePlatformExplorerClient, type WebsiteCoreAddresses } from '../../hooks'
import { promisePool } from '../../../utils/promisePool'
import type { NetworkType } from '../../../types'

const IDENTITY_BALANCE_TIMEOUT_MS = 10_000

export function usePermissionBalances (addresses: WebsiteCoreAddresses | null, identities: string[], network: NetworkType | null): {
  coreBalances: ReadonlyMap<string, bigint> | undefined
  identityBalances: ReadonlyMap<string, bigint> | undefined
} {
  const api = useExtensionAPI()
  const explorer = usePlatformExplorerClient()
  const [settings, loadSettings] = useAsyncState<boolean>(null)
  const [core, loadCore] = useAsyncState<ReadonlyMap<string, bigint>>(null)
  const [identityBalances, setIdentityBalances] = useState<ReadonlyMap<string, bigint>>()
  const showBalances = settings.data === false
  const identityKey = identities.join(',')

  useEffect(() => {
    void loadSettings(async () => (await api.getSettings()).hideBalance)
  }, [api, loadSettings])

  useEffect(() => {
    if (!showBalances || addresses == null) return
    const allAddresses = [...addresses.receiving, ...addresses.change]
    if (allAddresses.length === 0) return

    void loadCore(async () => {
      const balances = new Map(allAddresses.map(address => [address, 0n]))
      for (const { address, amount } of await api.listCoreUtxos()) {
        const current = balances.get(address)
        if (current != null) balances.set(address, current + BigInt(amount))
      }
      return balances
    })
  }, [api, addresses, loadCore, showBalances])

  useEffect(() => {
    setIdentityBalances(undefined)
    if (!showBalances || network == null || identityKey === '') return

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
  }, [explorer, identityKey, network, showBalances])

  return {
    coreBalances: showBalances && addresses != null ? core.data ?? undefined : undefined,
    identityBalances: showBalances ? identityBalances : undefined
  }
}
