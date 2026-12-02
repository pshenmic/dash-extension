import { StorageAdapter } from './storageAdapter'
import { ProxyStorageAdapter } from '../../backend/proxyStorageAdapter'

export class ExtensionStorageAdapter implements StorageAdapter {
  getAll = async (): Promise<object> => {
    return await chrome.storage.local.get()
  }

  get = async (key: string): Promise<object | string | number | null> => {
    const retrieved = await chrome.storage.local.get([key])

    if (retrieved[key] == null) {
      return null
    }

    return retrieved[key]
  }

  set = async (key: string, value: object | string | number): Promise<void> => {
    await chrome.storage.local.set({ [key]: value })
  }

  remove = async (key: string): Promise<void> => {
    await chrome.storage.local.remove(key)
  }

  // Serialize updates with the offscreen backend through the same service worker.
  replaceIfUnchanged = async (key: string, expected: object | null, value: object): Promise<boolean> =>
    await new ProxyStorageAdapter().replaceIfUnchanged(key, expected, value)
}
