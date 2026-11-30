import { useCallback, useEffect } from 'react'
import { CoreAddressChain } from '../../types/enums/CoreAddressChain'
import { useAsyncState, type AsyncState } from './useAsyncState'
import { useExtensionAPI } from './useExtensionAPI'

export function useWebsiteCoreAddresses (enabled: boolean): [AsyncState<string[]>, () => void] {
  const extensionAPI = useExtensionAPI()
  const [state, load] = useAsyncState<string[]>(null, { initialLoading: true })

  const refresh = useCallback((): void => {
    void load(async () => {
      const entries = await extensionAPI.listCoreAddresses()
      return entries.filter(entry => entry.chain === CoreAddressChain.receiving).map(entry => entry.address)
    })
  }, [extensionAPI, load])

  useEffect(() => {
    if (enabled) refresh()
  }, [enabled, refresh])

  return [state, refresh]
}
