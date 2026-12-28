import React from 'react'
import { PasswordGate } from '../../components/forms'
import type { PlatformIncoming } from './usePlatformIncoming'

interface IncomingGateProps {
  incoming: PlatformIncoming
  onClose?: () => void
}

export function IncomingGate ({ incoming, onClose }: IncomingGateProps): React.JSX.Element {
  return (
    <PasswordGate
      compact
      description='Enter your password to check for incoming shielded Dash and saved tokens.'
      submitLabel='Check incoming'
      pendingLabel='Checking…'
      isPending={incoming.busy}
      onCancel={onClose}
      onSubmit={async password => {
        const error = await incoming.load(password)
        if (error == null) onClose?.()
        return error
      }}
    />
  )
}
