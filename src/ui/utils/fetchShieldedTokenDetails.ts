import type { DashPlatformSDK } from 'dash-platform-sdk'
import type { NetworkType } from '../../types'
import type { SelectableToken } from '../components/controls'

export function assertShieldedTokenNetwork (sdk: DashPlatformSDK, network: NetworkType): void {
  if (sdk.getNetwork() !== network) throw new Error('Try again after the network switch finishes.')
}

export async function fetchShieldedTokenDetails (sdk: DashPlatformSDK, tokenId: string, network: NetworkType): Promise<{ hasShieldedPool: boolean } & Pick<SelectableToken, 'decimals' | 'localizations'>> {
  assertShieldedTokenNetwork(sdk, network)
  const { dataContractId, tokenContractPosition } = await sdk.tokens.getTokenContractInfo(tokenId)
  assertShieldedTokenNetwork(sdk, network)
  const contract = await sdk.dataContracts.getDataContractByIdentifier(dataContractId)
  assertShieldedTokenNetwork(sdk, network)
  const config = contract.tokens.find(token => token.position === tokenContractPosition)?.tokenConfiguration

  if (config == null) throw new Error('Token configuration was not found')

  const { decimals, localizations } = config.conventions
  const name = localizations.en ?? Object.values(localizations)[0]

  return {
    hasShieldedPool: config.hasShieldedPool,
    decimals,
    localizations: name != null ? { en: { singularForm: name.singularForm, pluralForm: name.pluralForm, shouldCapitalize: name.shouldCapitalize } } : {}
  }
}
