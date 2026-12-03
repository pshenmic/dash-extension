import React from 'react'
import { Text } from 'dash-ui-kit/react'
import { WebsitePermissionSelector } from '../../components/websites/WebsitePermissionSelector'

interface AppConnectPermissionsProps {
  identities: string[]
  identitiesLoaded: boolean
  identityBalances?: ReadonlyMap<string, bigint>
  selectedIdentities: string[]
  onIdentitiesChange: (identities: string[]) => void
}

export function AppConnectPermissions ({ identities, identitiesLoaded, identityBalances, selectedIdentities, onIdentitiesChange }: AppConnectPermissionsProps): React.JSX.Element {
  return (
    <div className='flex flex-col gap-2.5 px-4 py-3 rounded-3xl bg-dash-primary-dark-blue/[0.03]'>
      <Text size='sm' weight='medium'>Website access</Text>

      <div className='flex flex-col gap-1.5'>
        {identities.length > 0
          ? (
            <>
              <WebsitePermissionSelector type='identities' options={identities} selected={selectedIdentities} onChange={onIdentitiesChange} balances={identityBalances} />
              {selectedIdentities.length > 0 && <Text size='xs' dim>The site can request transaction signing for the identities you share. Each request needs your approval.</Text>}
            </>
            )
          : <Text size='xs' dim>{identitiesLoaded ? 'You can connect this wallet without a Platform identity.' : 'Loading identities…'}</Text>}
      </div>

      <Text size='xs' dim>You can share L1 addresses separately when the site requests them.</Text>
    </div>
  )
}
