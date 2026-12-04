import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { EventData } from '../../../types/EventData'
import { CoreBalance } from '../../../types/CoreBalance'
import { EmptyPayload } from '../../../types/messages/payloads/EmptyPayload'
import type { CoreBalanceReader } from '../../../types/CoreBalanceReader'
import { StorageAdapter } from '../../storage/storageAdapter'

/**
 * How much the wallet holds on Core, for a website that was granted a connection.
 * This is what `signer.getCoreBalance` calls.
 *
 * The sum is not computed here: it comes from the account's extended public key
 * and the explorer's gap scan, and this scope has no SDK to derive with, so it
 * is asked of the backend the same way a transition decode is. Only the total
 * crosses back - the wallet's transaction count, its used addresses and the
 * explorer's next free index are its own business, not the website's.
 *
 * The wallet asks GET_CORE_BALANCE of the backend and is answered with that
 * whole summary. A website sends the same method name on the page bus and is
 * answered here, by this narrower contract - the two buses have their own
 * handler tables, so the name is served once on each and never crosses.
 */
export class GetCoreBalanceHandler implements PublicAPIHandler {
  readCoreBalance: CoreBalanceReader
  storageAdapter: StorageAdapter

  constructor (readCoreBalance: CoreBalanceReader, storageAdapter: StorageAdapter) {
    this.readCoreBalance = readCoreBalance
    this.storageAdapter = storageAdapter
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<CoreBalance> {
    const { balance } = await this.readCoreBalance()

    return {
      balance,
      network: await this.storageAdapter.get('network') as string
    }
  }

  validatePayload (payload: EmptyPayload): null | string {
    return null
  }
}
