import React from 'react'
import { Text } from 'dash-ui-kit/react'
import { WebsitePermissionButton } from './WebsitePermissionButton'

interface WebsiteAddressLoadErrorProps {
  onRetry: () => void
  disabled: boolean
}

export function WebsiteAddressLoadError ({ onRetry, disabled }: WebsiteAddressLoadErrorProps): React.JSX.Element {
  return (
    <div className='flex flex-wrap items-center gap-2'>
      <Text size='xs' dim>Could not load L1 addresses</Text>
      <WebsitePermissionButton variant='action' onClick={onRetry} disabled={disabled}>
        <Text size='xs' weight='medium' className='!text-brand-dark'>Retry</Text>
      </WebsitePermissionButton>
    </div>
  )
}
