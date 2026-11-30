import { ExtensionStorageAdapter } from './storage/extensionStorageAdapter'
import { PublicAPI } from './api/PublicAPI'
import { EventData } from '../types/EventData'
import { MessagingMethods } from '../types/enums/MessagingMethods'
import { generateRandomHex } from '../utils/random'
import { injectScript } from '../utils/browser'
import { ext } from '../platform'
import type { StateTransitionInspection } from '../types/StateTransitionInspection'
import { GetCoreBalanceResponse } from '../types/messages/response/GetCoreBalanceResponse'

/**
 * Content script bootstrap.
 *
 * Nothing here may import the SDK, directly or transitively: pshenmic-dpp
 * allocates a `shared: true` WebAssembly.Memory while its module is evaluated,
 * and that needs `crossOriginIsolated`. A content script shares the website's
 * document, so it never has it, and the allocation throws.
 *
 * The public API owns website authorization and response filtering. It asks
 * the offscreen backend to decode transitions, read the Core balance and
 * persist website requests under extension-origin queue locks.
 */
export async function initApp (): Promise<void> {
  const extensionStorageAdapter = new ExtensionStorageAdapter()

  // The offscreen document broadcasts its reply with runtime.sendMessage,
  // which does not reach content scripts, so the service worker matches it by
  // id and answers over this same channel (see background/index.ts).
  const askBackend = async (method: MessagingMethods, payload: object = {}): Promise<any> => {
    const message: EventData = {
      id: generateRandomHex(8),
      context: 'dash-extension',
      type: 'request',
      method,
      payload,
      target: 'codec'
    }

    const reply = await ext.runtime.sendMessage(message)

    if (reply == null) {
      throw new Error('Backend did not answer the request')
    }

    if (reply.error != null) {
      throw new Error(reply.error)
    }

    return reply.payload
  }

  const inspectStateTransition = async (encoded: string): Promise<StateTransitionInspection> =>
    await askBackend(MessagingMethods.INSPECT_STATE_TRANSITION, { base64: encoded })

  // The balance of the whole account, summed from the explorer's gap scan over
  // the Core xpub - neither of which this scope can touch. Only the total is
  // handed to the public layer.
  const readCoreBalance = async (): Promise<{ balance: string }> => {
    const { balance }: GetCoreBalanceResponse = await askBackend(MessagingMethods.GET_CORE_BALANCE)

    return { balance }
  }

  const publicAPI = new PublicAPI(extensionStorageAdapter, inspectStateTransition, readCoreBalance,
    async (message, address, origin, scope) => await askBackend(MessagingMethods.REQUEST_MESSAGE_SIGNATURE, { message, address, origin, scope }))

  publicAPI.listen()

  injectScript(document, 'injectExtension.js')
}
