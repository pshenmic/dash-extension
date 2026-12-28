import React, { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Tabs } from 'dash-ui-kit/react'
import { withAccessControl } from '../../components/auth/withAccessControl'
import {
  useDashRate,
  useHideBalance,
  type UseHideBalanceResult,
  usePlatformAddresses,
  useShieldedAddresses,
  useWalletCapabilities,
  useWalletPlatformData
} from '../../hooks'
import type { OutletContext } from '../../types'
import type { NetworkType } from '../../../types'
import { toCreditsBigInt } from '../../../utils'
import { ActionRow } from '../home/ActionRow'
import { AddressesTab, type AddressType } from './AddressesTab'
import { BalanceBlock } from './BalanceBlock'
import { IdentitiesTab } from './IdentitiesTab'
import { usePlatformIncoming } from './usePlatformIncoming'
import { OverviewTab } from './OverviewTab'
import { TokensTab } from './TokensTab'
import { usePlatformOverview } from './usePlatformOverview'

// Keep forms and in-memory shielded balances scoped to one wallet and network.
function PlatformHomeState (): React.JSX.Element {
  const { currentNetwork, currentWallet } = useOutletContext<OutletContext>()
  const visibility = useHideBalance()
  return <PlatformDashboard key={`${currentNetwork ?? ''}:${currentWallet ?? ''}`} {...visibility} />
}

function PlatformDashboard ({ hideBalance, toggleHide }: UseHideBalanceResult): React.JSX.Element {
  const { availableIdentities, identitiesLoaded, currentNetwork, currentWallet, reloadIdentities } = useOutletContext<OutletContext>()
  const { hasAddressLayer } = useWalletCapabilities()
  const [activeTab, setActiveTab] = useState('overview')
  const [addressType, setAddressType] = useState<AddressType>('platform')
  const network: NetworkType = currentNetwork ?? 'testnet'
  const identities = identitiesLoaded ? availableIdentities : []
  const platformData = useWalletPlatformData(identities, network)
  const { rate, reload: reloadRate } = useDashRate(network)
  // Lives here, not in the tab: the balance block shares it and tab switches keep the data.
  const platform = usePlatformAddresses(network, currentWallet)
  // Shared by the balance slice and the Shield sub-tab.
  const shielded = useShieldedAddresses(network, currentWallet)
  const scope = hasAddressLayer && currentWallet != null ? { network, walletId: currentWallet } : null
  const incoming = usePlatformIncoming(scope, shielded)
  const overview = usePlatformOverview(identities, network, incoming.tokens)
  const waitingForIdentities = currentWallet != null && !identitiesLoaded
  const tokensLoading = waitingForIdentities || overview.tokensLoading || incoming.busy
  const totalsPending = waitingForIdentities || overview.tokensPending || (incoming.tokens == null && incoming.busy)
  const shieldedCredits = shielded.balance != null
    ? toCreditsBigInt(shielded.balance) ?? 0n
    : null

  const handleUnlockShielded = (): void => {
    setActiveTab('addresses')
    setAddressType('shield')
  }

  // A reload keeps the previous sum; only the first load has nothing to show.
  const identityCredits = platformData.loading && platformData.identities.length === 0
    ? null
    : platformData.totalCredits

  const handleRefresh = (): void => {
    reloadIdentities().catch(e => console.log('reloadIdentities error', e))
    platformData.reload()
    void platform.reload()
    void shielded.refresh()
    incoming.reloadSaved()
    reloadRate()
    overview.reload()
  }

  return (
    <div className='flex flex-col gap-6'>
      <BalanceBlock
        hide={hideBalance}
        onToggleHide={toggleHide}
        onRefresh={handleRefresh}
        identityCredits={identityCredits}
        identitiesLoading={platformData.loading}
        platform={platform}
        shieldedCredits={shieldedCredits}
        shieldedSyncing={shielded.isSyncing}
        shieldedLoading={shielded.isRefreshing}
        onUnlockShielded={handleUnlockShielded}
        rate={rate}
        loading={platformData.loading || platform.isLoading || shielded.isRefreshing}
        hasAddressLayer={hasAddressLayer}
      />
      <ActionRow scope='platform' />
      <Tabs
        size={hasAddressLayer ? 'lg' : 'xl'}
        value={activeTab}
        onValueChange={setActiveTab}
        items={[
          {
            value: 'overview',
            label: 'Overview',
            content: (
              <OverviewTab
                hide={hideBalance}
                identities={identities}
                platformData={platformData}
                overview={overview}
                rate={rate}
                incoming={scope != null ? incoming : null}
                tokensLoading={tokensLoading}
                totalsPending={totalsPending}
              />
            )
          },
          {
            value: 'tokens',
            label: 'Tokens',
            content: (
              <TokensTab
                hide={hideBalance}
                onToggleHide={toggleHide}
                overview={overview}
                identities={platformData.identities}
                loading={tokensLoading}
                totalsPending={totalsPending}
                incoming={scope != null ? incoming : null}
                shieldedError={shielded.error}
              />
            )
          },
          {
            value: 'identities',
            label: 'Identities',
            content: (
              <IdentitiesTab hide={hideBalance} identities={identities} platformData={platformData} />
            )
          },
          ...(hasAddressLayer
            ? [{
                value: 'addresses',
                label: 'Addresses',
                content: (
                  <AddressesTab
                    hide={hideBalance}
                    platform={platform}
                    shielded={shielded}
                    incoming={incoming}
                    addressType={addressType}
                    onAddressTypeChange={setAddressType}
                  />
                )
              }]
            : [])
        ]}
      />
    </div>
  )
}

export default withAccessControl(PlatformHomeState, { requireWallet: false })
