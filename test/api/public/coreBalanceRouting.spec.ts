import { installWebLocks } from '../../helpers/webLocks'
import { QueueCoreTransactionSignatureHandler } from '../../../src/content-script/api/private/coreTransactionSignatures/queueCoreTransactionSignature'
import { CoreTransactionSignaturesRepository } from '../../../src/content-script/repository/CoreTransactionSignaturesRepository'
import { AppConnectRepository } from '../../../src/content-script/repository/AppConnectRepository'
import { ExtensionStorageAdapter } from '../../../src/content-script/storage/extensionStorageAdapter'
import hash from 'hash.js'
import { initApp } from '../../../src/content-script/initApp'
import { attachMessaging } from '../../../src/backend/attachMessaging'
import { MessageDispatcher } from '../../../src/content-script/api/MessageDispatcher'
import { GetCoreBalanceHandler } from '../../../src/content-script/api/private/core/getCoreBalance'
import type { PrivateAPI } from '../../../src/content-script/api/PrivateAPI'
import { PublicAPIClient } from '../../../src/types/PublicAPIClient'
import { PrivateAPIClient } from '../../../src/types/PrivateAPIClient'
import { MessagingMethods } from '../../../src/types/enums/MessagingMethods'
import { AppConnectStatus } from '../../../src/types/enums/AppConnectStatus'
import type { EventData } from '../../../src/types/EventData'

jest.mock('../../../src/utils/browser', () => ({ ...jest.requireActual('../../../src/utils/browser'), injectScript: jest.fn() }))
jest.mock('../../../src/backend/inspectStateTransition', () => ({
  InspectStateTransitionHandler: jest.fn()
}))

// Keep page and runtime buses separate, as in Chrome. Run the actual bootstrap,
// service worker and offscreen routing, with the real private balance handler.
// Only wallet/explorer dependencies and browser primitives are supplied here.
describe('Core balance across page and backend transports', () => {
  const origin = 'https://app.example.com'
  const connectionId = hash.sha256().update(origin).digest('hex').substring(0, 6)
  const summary = {
    balance: 7n,
    received: 100n,
    sent: 93n,
    txCount: 12,
    usedAddressCount: 4,
    nextUnused: { receiving: 5, change: 2 }
  }
  const privateResponse = { ...summary, balance: '7', received: '100', sent: '93' }
  const originalWindow = global.window
  const originalRuntime = chrome.runtime
  const originalStorage = chrome.storage
  const originalOffscreen = chrome.offscreen
  const originalDocument = global.document
  let values: Record<string, any>
  let pageMessages: EventData[]
  let runtimeMessages: EventData[]
  let explorer: { getXpubSummary: jest.Mock }
  let wallet: { getCurrent: jest.Mock, getCoreAccountXpub: jest.Mock }
  let dispatch: jest.SpyInstance
  let uninstallLocks: () => void

  beforeEach(async () => {
    uninstallLocks = installWebLocks()
    jest.useFakeTimers()
    values = {
      network: 'testnet',
      currentWalletId: 'wallet1',
      appConnects_testnet_wallet1: {
        [connectionId]: { id: connectionId, url: origin, status: AppConnectStatus.approved, identities: [] }
      }
    }
    pageMessages = []
    runtimeMessages = []
    const pageListeners = new Set<(event: any) => void>()
    const runtimeListeners = new Set<(...args: any[]) => any>()
    global.window = {
      crypto: globalThis.crypto,
      addEventListener: (_type: string, listener: any) => pageListeners.add(listener),
      removeEventListener: (_type: string, listener: any) => pageListeners.delete(listener),
      postMessage: (data: EventData) => {
        pageMessages.push(data)
        for (const listener of [...pageListeners]) listener({ data, origin })
      }
    } as any
    global.document = {} as any
    chrome.storage = {
      local: {
        get: async (keys?: string[]) => keys == null ? structuredClone(values) : { [keys[0]]: structuredClone(values[keys[0]] ?? null) },
        set: async (entries: object) => { Object.assign(values, structuredClone(entries)) }
      }
    } as any
    chrome.offscreen = { hasDocument: async () => true } as any
    chrome.runtime = {
      onMessage: {
        addListener: (listener: any) => runtimeListeners.add(listener),
        removeListener: (listener: any) => runtimeListeners.delete(listener)
      },
      onStartup: { addListener: jest.fn() },
      onInstalled: { addListener: jest.fn() },
      sendMessage: async (data: EventData) => {
        runtimeMessages.push(data)
        return await new Promise(resolve => {
          let pending = false
          for (const listener of [...runtimeListeners]) {
            if (listener(data, {}, resolve) === true) pending = true
          }
          if (!pending) resolve(undefined)
        })
      }
    } as any

    wallet = {
      getCurrent: jest.fn(async () => ({ network: 'testnet' })),
      getCoreAccountXpub: jest.fn(async () => 'currentAccountXpub')
    }
    explorer = { getXpubSummary: jest.fn(async () => summary) }
    const storage = new ExtensionStorageAdapter()
    const privateAPI = new MessageDispatcher({
      [MessagingMethods.REQUEST_CORE_TRANSACTION_SIGNATURE]: new QueueCoreTransactionSignatureHandler(new CoreTransactionSignaturesRepository(storage), new AppConnectRepository(storage)),
      [MessagingMethods.GET_CORE_BALANCE]: new GetCoreBalanceHandler(wallet as any, explorer as any, {} as any)
    })
    dispatch = jest.spyOn(privateAPI, 'handleMessage')

    // Reload just the worker to register its listeners on this case's runtime.
    jest.isolateModules(() => { require('../../../src/background/index') })
    attachMessaging(Promise.resolve(privateAPI as unknown as PrivateAPI))
    await initApp()
  })

  afterEach(() => {
    uninstallLocks()
    jest.clearAllTimers()
    jest.useRealTimers()
    global.window = originalWindow
    global.document = originalDocument
    chrome.runtime = originalRuntime
    chrome.storage = originalStorage
    chrome.offscreen = originalOffscreen
  })

  it('uses the same method on separate channels and returns only the public contract', async () => {
    expect(await new PublicAPIClient().getCoreBalance()).toEqual({ balance: '7', network: 'testnet' })
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(explorer.getXpubSummary).toHaveBeenCalledWith('currentAccountXpub', 'testnet')
    expect(wallet.getCoreAccountXpub).toHaveBeenCalledWith(0)

    const pageRequest = pageMessages.find(message => message.type === 'request') as EventData
    const backendRequest = runtimeMessages.find(message => message.target === 'codec') as EventData
    expect(pageRequest.method).toBe(MessagingMethods.GET_CORE_BALANCE)
    expect(backendRequest.method).toBe(pageRequest.method)
    expect(backendRequest.id).not.toBe(pageRequest.id)
    expect(runtimeMessages.map(message => message.target ?? message.type)).toEqual(['codec', 'offscreen', 'response'])
    expect(pageMessages).toHaveLength(2)
    expect(pageMessages[1]).toMatchObject({ id: pageRequest.id, type: 'response', payload: { balance: '7', network: 'testnet' } })
    expect(runtimeMessages[2]).toMatchObject({ id: backendRequest.id, payload: privateResponse })
  })

  it('correlates concurrent public and private calls independently', async () => {
    explorer.getXpubSummary
      .mockImplementationOnce(async () => await new Promise(resolve => {
        setTimeout(() => resolve(summary), 10)
      }))
      .mockResolvedValueOnce({ ...summary, balance: 99n })
    const publicCall = new PublicAPIClient().getCoreBalance()
    const privateCall = new PrivateAPIClient().getCoreBalance()
    await jest.advanceTimersByTimeAsync(10)

    expect(await privateCall).toEqual(privateResponse)
    expect(await publicCall).toEqual({ balance: '99', network: 'testnet' })
    expect(dispatch).toHaveBeenCalledTimes(2)
  })

  it('keeps the full account summary available through the private transport', async () => {
    expect(await new PrivateAPIClient().getCoreBalance()).toEqual(privateResponse)
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(pageMessages).toEqual([])
  })

  it('refuses an unapproved origin before sending any backend request', async () => {
    values.appConnects_testnet_wallet1[connectionId].status = AppConnectStatus.pending
    await expect(new PublicAPIClient().getCoreBalance()).rejects.toBe(`Application on url ${origin} is not authorized`)
    expect(runtimeMessages).toEqual([])
    expect(dispatch).not.toHaveBeenCalled()
  })

  it('returns backend errors to the page without retrying or recursing', async () => {
    explorer.getXpubSummary.mockRejectedValue(new Error('Explorer unavailable'))
    await expect(new PublicAPIClient().getCoreBalance()).rejects.toBe('Explorer unavailable')
    expect(dispatch).toHaveBeenCalledTimes(1)
    expect(pageMessages[1]).toMatchObject({ payload: null, error: 'Explorer unavailable' })
    expect(runtimeMessages).toHaveLength(3)
  })

  it('does not forward other private methods even with an offscreen target from the page', async () => {
    const postMessage = window.postMessage
    jest.spyOn(window, 'postMessage').mockImplementation((message: EventData) => {
      postMessage({ ...message, target: 'offscreen' })
    })
    await expect(new PublicAPIClient()._rpcCall(MessagingMethods.GET_ALL_WALLETS, {}))
      .rejects.toBe('Could not find handler for method GET_ALL_WALLETS')
    expect(runtimeMessages).toEqual([])
    expect(dispatch).not.toHaveBeenCalled()
  })
  it('queues through the real worker/offscreen route, keeps polling identity and ignores page-supplied scope or IDs', async () => {
    const client = new PublicAPIClient()
    const first: any = await client._rpcCall(MessagingMethods.REQUEST_CORE_TRANSACTION_SIGNATURE, {
      hex: '0100',
      id: 'attacker-id',
      requestKey: 'attacker-key',
      origin: 'https://evil.example',
      scope: { network: 'mainnet', walletId: 'other' },
      method: MessagingMethods.APPROVE_CORE_TRANSACTION_SIGNATURE
    })
    const second = await client.requestCoreTransactionSignature('0100')
    expect(first.request.id).toBe(second.request.id)
    expect(first.request.id).not.toBe('attacker-id')
    expect(first.redirectUrl).toContain(first.request.id)
    expect(Object.keys(values.coreTransactionSignatures_testnet_wallet1)).toEqual([first.request.id])
    expect(values.coreTransactionSignatures_mainnet_other).toBeUndefined()
    const request = runtimeMessages.find(message => message.target === 'codec') as EventData
    expect(request.payload).toEqual({ hex: '0100', origin, scope: { network: 'testnet', walletId: 'wallet1' } })
    expect(Object.keys(first.request).sort()).toEqual(['error', 'hex', 'id', 'origin', 'signedHex', 'status', 'txid'])
    expect(dispatch).toHaveBeenCalledTimes(2)
    expect(runtimeMessages).toHaveLength(6)
  })

  it('refuses unapproved queue creation without a runtime request', async () => {
    values.appConnects_testnet_wallet1[connectionId].status = AppConnectStatus.pending
    await expect(new PublicAPIClient().requestCoreTransactionSignature('0100')).rejects.toBe(`Application on url ${origin} is not authorized`)
    expect(runtimeMessages).toEqual([])
  })

  it('cannot use the page request path to invoke private signing or rejection', async () => {
    for (const method of [MessagingMethods.APPROVE_CORE_TRANSACTION_SIGNATURE, MessagingMethods.REJECT_CORE_TRANSACTION_SIGNATURE]) {
      await expect(new PublicAPIClient()._rpcCall(method, { id: 'id', password: 'test', target: 'codec' }))
        .rejects.toBe(`Could not find handler for method ${method}`)
    }
    expect(runtimeMessages).toEqual([])
  })
  it('propagates backend persistence failure to the site without a phantom request', async () => {
    const write = jest.spyOn(chrome.storage.local, 'set') as unknown as jest.SpyInstance<Promise<void>, [object]>
    write.mockRejectedValueOnce(new Error('Storage unavailable'))
    try {
      await expect(new PublicAPIClient().requestCoreTransactionSignature('0100')).rejects.toBe('Storage unavailable')
      expect(values.coreTransactionSignatures_testnet_wallet1).toBeUndefined()
    } finally { write.mockRestore() }
  })
})
