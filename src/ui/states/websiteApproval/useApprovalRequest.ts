import { useCallback, useEffect } from 'react'
import type { PrivateAPIClient } from '../../../types/PrivateAPIClient'
import { useAsyncState, type AsyncState } from '../../hooks/useAsyncState'
import { useExtensionAPI } from '../../hooks/useExtensionAPI'

interface ApprovalRequestState<T> extends AsyncState<T> {
  refresh: () => Promise<void>
  setData: (data: T) => void
}

export function useApprovalRequest<T> (id: string, read: (api: PrivateAPIClient, id: string) => Promise<T>): ApprovalRequestState<T> {
  const api = useExtensionAPI()
  const [state, load, setData] = useAsyncState<T>(null, { initialLoading: true })
  const refresh = useCallback(async () => {
    await load(async () => await read(api, id), { keepData: true })
  }, [api, id, load, read])

  useEffect(() => { void refresh() }, [refresh])

  return { ...state, refresh, setData }
}
