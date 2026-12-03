import React, { useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Text } from 'dash-ui-kit/react'
import type { AppConnect, PrivateAPIClient } from '../../../types'
import { AppConnectStatus } from '../../../types/enums/AppConnectStatus'
import ScreenLoader from '../../components/layout/screens/ScreenLoader'
import { useExtensionAPI } from '../../hooks'
import type { OutletContext } from '../../types'
import { ApprovalPanel } from '../websiteApproval/ApprovalPanel'
import { useApprovalRequest } from '../websiteApproval/useApprovalRequest'
import type { ApprovalScreenProps } from '../websiteApproval/WebsiteApprovalRoute'
import { AppConnectPermissions } from './AppConnectPermissions'
import { useIdentityPermissionBalances } from './useIdentityPermissionBalances'

const title = 'Connection Request'
const descriptions = {
  approved: 'This connection request has already been approved.',
  rejected: 'This connection request has already been cancelled.',
  error: 'This connection request could not be processed.'
}

const read = async (api: PrivateAPIClient, id: string): Promise<AppConnect | null> => await api.getAppConnect(id)

export default function AppConnectState ({ id }: ApprovalScreenProps): React.JSX.Element {
  const { data, loading, error } = useApprovalRequest(id, read)

  if (data == null) {
    return loading
      ? <ScreenLoader />
      : <ApprovalPanel title={title} websiteHero notice={error ?? 'Connection request not found'} />
  }

  if (data.status !== AppConnectStatus.pending) {
    return (
      <ApprovalPanel
        title='Request already processed'
        websiteHero
        origin={data.url}
        description={descriptions[data.status]}
      />
    )
  }

  return <AppConnectForm appConnect={data} />
}

function AppConnectForm ({ appConnect }: { appConnect: AppConnect }): React.JSX.Element {
  const api = useExtensionAPI()
  const { availableIdentities, identitiesLoaded, currentNetwork } = useOutletContext<OutletContext>()
  const [pickedIdentities, setPickedIdentities] = useState<string[] | null>(null)
  const identityOptions = identitiesLoaded ? availableIdentities.map(identity => identity.identifier) : []
  const identityBalances = useIdentityPermissionBalances(identityOptions, currentNetwork)
  const identities = identityOptions.filter(identity => pickedIdentities?.includes(identity) ?? true)

  return (
    <ApprovalPanel
      title={title}
      websiteHero
      origin={appConnect.url}
      approve={async () => {
        await api.approveAppConnect(appConnect.id, identities, [])
        window.close()
      }}
      approveLabel='Connect'
      approvingLabel='Connecting…'
      approvalDisabled={!identitiesLoaded}
      needsPassword={false}
      cancel={async () => { await api.rejectAppConnect(appConnect.id) }}
    >
      <AppConnectPermissions
        identities={identityOptions}
        identitiesLoaded={identitiesLoaded}
        identityBalances={identityBalances}
        selectedIdentities={identities}
        onIdentitiesChange={setPickedIdentities}
      />
      <Text size='xs' weight='medium' dim className='text-center'>Only connect to websites you trust.</Text>
    </ApprovalPanel>
  )
}
