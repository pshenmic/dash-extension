import React, { useEffect, useState } from 'react'
import { Text } from 'dash-ui-kit/react'
import { InlineSpinner } from '../../components/common'
import { WebsiteAddressLoadError } from '../../components/websites/WebsiteAddressLoadError'
import { WebsitePermissionSelector } from '../../components/websites/WebsitePermissionSelector'
import type { AsyncState, WebsiteCoreAddresses } from '../../hooks'

interface AppConnectPermissionsProps {
  identities: string[]
  identitiesLoaded: boolean
  identityBalances?: ReadonlyMap<string, bigint>
  selectedIdentities: string[]
  onIdentitiesChange: (identities: string[]) => void
  addresses: AsyncState<WebsiteCoreAddresses>
  coreBalances?: ReadonlyMap<string, bigint>
  addressesSkipped: boolean
  selectedAddresses: string[]
  onAddressesChange: (addresses: string[]) => void
  reloadAddresses: () => void
  onSkipAddresses?: () => void
  disabled: boolean
}

const SKIP_ADDRESSES_DELAY_MS = 3000

function LoadingAddresses ({ onSkip, disabled }: { onSkip?: () => void, disabled: boolean }): React.JSX.Element {
  const [canSkip, setCanSkip] = useState(false)

  useEffect(() => {
    const timeout = setTimeout(() => setCanSkip(true), SKIP_ADDRESSES_DELAY_MS)
    return () => clearTimeout(timeout)
  }, [])

  return (
    <div className='flex flex-wrap items-center gap-x-3 gap-y-1'>
      <div role='status' className='inline-flex items-center gap-1.5 rounded-full bg-white px-2 py-1'>
        <span aria-hidden='true' className='flex'>
          <InlineSpinner className='size-3 text-dash-brand motion-reduce:animate-none' />
        </span>
        <Text size='sm' weight='medium' dim>Loading L1 addresses...</Text>
      </div>
      {canSkip && onSkip != null && (
        <button
          type='button'
          className='rounded-sm px-1 py-1 text-xs font-medium text-brand-dark underline underline-offset-2 cursor-pointer hover:text-dash-primary-dark-blue focus-visible:outline-2 focus-visible:outline-dash-brand disabled:cursor-default disabled:opacity-60'
          aria-label='Skip for now (L1 addresses)'
          disabled={disabled}
          onClick={onSkip}
        >
          Skip for now
        </button>
      )}
    </div>
  )
}

export function AppConnectPermissions ({ identities, identitiesLoaded, identityBalances, selectedIdentities, onIdentitiesChange, addresses, coreBalances, addressesSkipped, selectedAddresses, onAddressesChange, reloadAddresses, onSkipAddresses, disabled }: AppConnectPermissionsProps): React.JSX.Element {
  const loadingAddresses = addresses.loading && !addressesSkipped
  const available = addresses.data
  const hasChangeAddresses = (available?.change.length ?? 0) > 0

  return (
    <div className='flex flex-col gap-2.5 px-4 py-3 rounded-3xl bg-dash-primary-dark-blue/[0.03]'>
      <Text size='sm' weight='medium'>Share with this website</Text>

      <div className='flex flex-col gap-1.5'>
        {identities.length > 0
          ? (
            <>
              <WebsitePermissionSelector type='identities' options={identities} selected={selectedIdentities} onChange={onIdentitiesChange} balances={identityBalances} disabled={disabled} />
              {selectedIdentities.length > 0 && <Text size='xs' dim>The website can request L2 transaction signing for these identities. Each request needs your approval.</Text>}
            </>
            )
          : <Text size='xs' dim>{identitiesLoaded ? 'This wallet has no identities yet' : 'Loading identities...'}</Text>}
      </div>

      <div className='flex flex-col gap-1.5'>
        {loadingAddresses && <LoadingAddresses onSkip={onSkipAddresses} disabled={disabled} />}
        {addressesSkipped && <Text size='sm' weight='medium' dim className='self-start rounded-full bg-white px-2 py-1'>No L1 addresses selected</Text>}
        {available != null && (available.receiving.length > 0 || hasChangeAddresses
          ? <WebsitePermissionSelector type='addresses' options={available.receiving} changeAddresses={available.change} selected={selectedAddresses} onChange={onAddressesChange} balances={coreBalances} disabled={disabled} />
          : <Text size='xs' dim>This wallet has no L1 addresses available</Text>)}
        {hasChangeAddresses
          ? <Text size='xs' dim>Wallet change is DASH returned to you after a payment. The site receives only the addresses you select.</Text>
          : (loadingAddresses || selectedAddresses.length > 0) && <Text size='xs' dim>Addresses from this wallet for receiving DASH.</Text>}
        {addresses.error != null && (
          <WebsiteAddressLoadError onRetry={reloadAddresses} disabled={disabled} />
        )}
      </div>
    </div>
  )
}
