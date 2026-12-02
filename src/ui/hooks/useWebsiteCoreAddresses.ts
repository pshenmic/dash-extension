import { useCallback, useEffect } from 'react'
import { CoreAddressChain } from '../../types/enums/CoreAddressChain'
import { useAsyncState, type AsyncState } from './useAsyncState'
import { useExtensionAPI } from './useExtensionAPI'

export interface WebsiteCoreAddresses {
  receiving: string[]
  change: string[]
}

export function useWebsiteCoreAddresses (enabled: boolean): [AsyncState<WebsiteCoreAddresses>, () => void] {
  const extensionAPI = useExtensionAPI()
  const [state, load] = useAsyncState<WebsiteCoreAddresses>(null, { initialLoading: true })

  const refresh = useCallback((): void => {
    void load(async () => {
      const entries = await extensionAPI.listCoreAddresses()
      const addresses: WebsiteCoreAddresses = { receiving: [], change: [] }
      for (const entry of entries) {
        if (entry.chain === CoreAddressChain.receiving) addresses.receiving.push(entry.address)
        if (entry.chain === CoreAddressChain.change) addresses.change.push(entry.address)
      }
      return addresses
    })
  }, [extensionAPI, load])

  useEffect(() => {
    if (enabled) refresh()
  }, [enabled, refresh])

  return [state, refresh]
}
