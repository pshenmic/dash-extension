import { ext } from '../../platform'
import type { RepositoryScope } from '../../types'
import { getShieldedTokenStorageKeys } from '../../utils'

type Listener = () => void

let running = 0
const listeners = new Set<Listener>()

const notify = (): void => {
  listeners.forEach(listener => listener())
}

export const isShieldedSyncRunning = (): boolean => running > 0

// Subscribes to sync start and finish; returns the unsubscribe function.
export const onShieldedSyncChange = (listener: Listener): () => void => {
  listeners.add(listener)

  return () => { listeners.delete(listener) }
}

export const trackShieldedSync = async <T>(sync: Promise<T>): Promise<T> => {
  running += 1
  notify()

  try {
    return await sync
  } finally {
    running -= 1
    notify()
  }
}

// The backend can finish a token operation after its popup has closed.
export const onShieldedTokensChange = (scope: RepositoryScope, listener: Listener): (() => void) => {
  const keys = getShieldedTokenStorageKeys(scope)
  const changes = ext?.storage?.local?.onChanged
  const handleChange = (changed: Record<string, chrome.storage.StorageChange>): void => {
    if (keys.ids in changed || keys.balances in changed) listener()
  }

  changes?.addListener(handleChange)
  return () => { changes?.removeListener(handleChange) }
}
