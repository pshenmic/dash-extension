import { DashPlatformSDK } from 'dash-platform-sdk'
import { WalletRepository } from '../../../repository/WalletRepository'
import { CoreExplorerService } from '../../../services/CoreExplorerService'
import { CoreUtxosService } from '../../../services/CoreUtxosService'
import { AddressRequestCandidate } from '../../../../types/AddressRequest'
import { AddressRequestType } from '../../../../types/enums/AddressRequestType'
import { CoreAddressChain } from '../../../../types/enums/CoreAddressChain'
import { NetworkType } from '../../../../types/PlatformExplorer'
import { deriveCoreAddressesFromXpub } from '../../../../utils/coreAddresses'

const ACCOUNT = 0

/**
 * The addresses the approval screen may offer for one kind of request.
 *
 * Computed here rather than taken from the screen, and computed again when the
 * user approves: the screen shows what this says, and a grant is checked
 * against it, so nothing outside this list can be handed to a website.
 *
 * Change addresses are left out of both kinds, the same rule the receive
 * address and the connection grant already follow - they are an internal
 * concern of spending. For `send` that means a wallet whose coins sit only on
 * change addresses has nothing to offer, and the user is told so rather than
 * shown an address they did not expect to share.
 */
export const listAddressCandidates = async (
  type: AddressRequestType,
  walletRepository: WalletRepository,
  coreExplorer: CoreExplorerService,
  coreUtxos: CoreUtxosService,
  sdk: DashPlatformSDK
): Promise<AddressRequestCandidate[]> => {
  const wallet = await walletRepository.getCurrent()

  if (wallet == null) {
    throw new Error('No wallet is chosen')
  }

  const xpub = await walletRepository.getCoreAccountXpub(ACCOUNT)

  if (xpub == null) {
    throw new Error('Core xpub is not initialized. Call INIT_ACCOUNT_XPUBS with the wallet password after unlocking')
  }

  if (type === AddressRequestType.receive) {
    const { nextUnused } = await coreExplorer.getXpubSummary(xpub, wallet.network as NetworkType)

    // The first address that has not appeared on-chain yet, derived locally
    // from the cached xpub. Reading it does not consume it: the same one comes
    // back until something is paid to it, which is how Core wallets present a
    // receive address.
    const [entry] = deriveCoreAddressesFromXpub(
      sdk, xpub, wallet.network, ACCOUNT, CoreAddressChain.receiving, 1, nextUnused.receiving
    )

    return [{ address: entry.address, balanceDuffs: '0' }]
  }

  const funded = await coreUtxos.fundedAddresses(wallet, xpub, ACCOUNT)

  return funded
    .filter(entry => entry.chain === CoreAddressChain.receiving)
    .map(entry => ({ address: entry.address, balanceDuffs: entry.balanceDuffs.toString() }))
}
