import { PublicAPIContext, PublicAPIHandler } from '../PublicAPIHandler'
import { EventData } from '../../../types/EventData'
import { GetWalletBalanceResponse } from '../../../types/messages/response/GetWalletBalanceResponse'
import { EmptyPayload } from '../../../types/messages/payloads/EmptyPayload'
import type { WalletBalanceReader } from '../../../types/WalletBalanceReader'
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
 */
export class GetWalletBalanceHandler implements PublicAPIHandler {
  readWalletBalance: WalletBalanceReader
  storageAdapter: StorageAdapter

  constructor (readWalletBalance: WalletBalanceReader, storageAdapter: StorageAdapter) {
    this.readWalletBalance = readWalletBalance
    this.storageAdapter = storageAdapter
  }

  async handle (event: EventData, context: PublicAPIContext): Promise<GetWalletBalanceResponse> {
    const { balance } = await this.readWalletBalance()

    return {
      balance,
      network: await this.storageAdapter.get('network') as string
    }
  }

  validatePayload (payload: EmptyPayload): null | string {
    return null
  }
}
