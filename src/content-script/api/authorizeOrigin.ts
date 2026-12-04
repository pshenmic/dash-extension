import { AppConnectRepository } from '../repository/AppConnectRepository'
import { AppConnectStatus } from '../../types/enums/AppConnectStatus'
import { MessagingMethods } from '../../types/enums/MessagingMethods'
import type { AppConnect } from '../../types/AppConnect'

/**
 * Gate a request from a webpage on the connection that website was granted.
 *
 * Connecting is the one thing an unknown origin may ask for. Everything else
 * needs an approved connection, and the caller is handed it so that it can
 * serve only what this website was granted.
 *
 * Shared by the page-side and backend-side dispatchers so that moving a handler
 * across that boundary cannot quietly drop the check.
 */
/**
 * Methods a website may call about a payment request it made itself.
 *
 * They are not gated on a live connection: a request keeps the wallet and the
 * network it was made against, and the website has to be able to follow it to
 * the end even after the user switches to a wallet it has no connection to, or
 * disconnects it outright. Each of them answers only for a request whose own
 * origin matches the caller, which is what stands in for the connection here.
 */
const REQUEST_BOUND_METHODS: string[] = [
  MessagingMethods.GET_TRANSFER_STATUS,
  MessagingMethods.CANCEL_TRANSFER_REQUEST
]

export async function authorizeOrigin (
  method: string,
  appConnectRepository: AppConnectRepository,
  origin: string
): Promise<AppConnect | null> {
  const appConnect = await appConnectRepository.getByURL(origin)

  const needsConnection = method !== MessagingMethods.CONNECT_APP && !REQUEST_BOUND_METHODS.includes(method)

  if (needsConnection && (appConnect == null || appConnect.status !== AppConnectStatus.approved)) {
    throw new Error(`Application on url ${origin} is not authorized`)
  }

  return appConnect
}
