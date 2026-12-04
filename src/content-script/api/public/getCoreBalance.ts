import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { EventData } from '../../../types/EventData'
import { GetWalletBalanceResponse } from '../../../types/messages/response/GetWalletBalanceResponse'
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
 * It answers GET_WALLET_BALANCE, not GET_CORE_BALANCE: that one is the
 * wallet's own read, the one this handler asks on the website's behalf, and
 * it answers with the whole account summary. Two answers, two methods.
 */
export class GetCoreBalanceHandler implements PublicAPIHandler {
  readCoreBalance: CoreBalanceReader
  storageAdapter: StorageAdapter

  constructor (readCoreBalance: CoreBalanceReader, storageAdapter: StorageAdapter) {
    this.readCoreBalance = readCoreBalance
    this.storageAdapter = storageAdapter
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<GetWalletBalanceResponse> {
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
