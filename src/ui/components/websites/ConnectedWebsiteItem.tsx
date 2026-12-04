import React, { useState } from 'react'
import { Button, Text, WebIcon } from 'dash-ui-kit/react'
import { WebsitePermissionButton } from './WebsitePermissionButton'
import { WebsitePermissionSelectors, type WebsitePermission } from './WebsitePermissionSelector'
import { getFaviconUrl } from '../../../utils'
import type { AppConnect } from '../../../types'

interface ConnectedWebsiteItemProps {
  website: AppConnect
  walletIdentities: string[]
  walletAddresses: string[] | null
  isDisconnecting: boolean
  isSaving: boolean
  disabled: boolean
  onDisconnect: (websiteId: string) => void
  onPermissionChange: (websiteId: string, type: 'identities' | 'addresses', values: string[]) => void
}

const hostOf = (url: string): string => {
  try {
    return new URL(url).hostname
  } catch {
    return url
  }
}

export const ConnectedWebsiteItem: React.FC<ConnectedWebsiteItemProps> = ({
  website,
  walletIdentities,
  walletAddresses,
  isDisconnecting,
  isSaving,
  disabled,
  onDisconnect,
  onPermissionChange
}) => {
  const [faviconFailed, setFaviconFailed] = useState(false)
  const grantedAddresses = website.addresses ?? []
  const hasUnavailableAddresses = grantedAddresses.some(address => walletAddresses?.includes(address) !== true)
  const permissions: WebsitePermission[] = []

  if (walletIdentities.length > 0) {
    permissions.push({
      type: 'identities',
      options: walletIdentities,
      selected: website.identities,
      onChange: values => onPermissionChange(website.id, 'identities', values)
    })
  }
  if (walletAddresses != null && walletAddresses.length > 0) {
    permissions.push({
      type: 'addresses',
      options: walletAddresses,
      selected: grantedAddresses,
      onChange: values => onPermissionChange(website.id, 'addresses', values)
    })
  }

  return (
    <div className='flex flex-col gap-3 p-4 rounded-3xl bg-dash-primary-dark-blue/[0.03]'>
      <div className='flex items-center justify-between gap-3'>
        <div className='flex items-center gap-3 min-w-0'>
          <div className='flex items-center justify-center size-10 shrink-0 rounded-full bg-white'>
            {faviconFailed
              ? <WebIcon />
              : <img src={getFaviconUrl(website.url, 32)} alt='' className='size-5 rounded-sm' onError={() => setFaviconFailed(true)} />}
          </div>
          <Text size='sm' weight='medium' className='truncate'>{hostOf(website.url)}</Text>
        </div>

        <Button
          size='sm'
          colorScheme='lightBlue'
          className='h-8 !min-h-auto shrink-0'
          onClick={() => onDisconnect(website.id)}
          disabled={disabled}
        >
          {isDisconnecting ? 'Disconnecting...' : 'Disconnect'}
        </Button>
      </div>

      <div className='flex flex-col gap-2'>
        {walletIdentities.length === 0 && <Text size='xs' dim>This wallet has no identities yet</Text>}
        {permissions.length > 0 && <WebsitePermissionSelectors permissions={permissions} disabled={disabled} />}
        {hasUnavailableAddresses && (
          <div className='flex flex-wrap items-center gap-2'>
            <Text size='xs' dim>{grantedAddresses.length} L1 address{grantedAddresses.length === 1 ? '' : 'es'} shared</Text>
            <WebsitePermissionButton variant='action' disabled={disabled} onClick={() => onPermissionChange(website.id, 'addresses', [])}>
              <Text size='sm' weight='medium' className='!text-brand-dark'>Revoke L1 access</Text>
            </WebsitePermissionButton>
          </div>
        )}
        {walletAddresses?.length === 0 && !hasUnavailableAddresses && <Text size='xs' dim>This wallet has no L1 addresses available</Text>}
        {isSaving && <Text size='xs' dim role='status'>Saving permissions...</Text>}
      </div>
    </div>
  )
}
