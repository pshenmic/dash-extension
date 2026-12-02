import React, { useEffect, useState } from 'react'
import { useOutletContext, useParams } from 'react-router-dom'
import { Text, Button } from 'dash-ui-kit/react'
import { useExtensionAPI, useAsyncState } from '../../hooks'
import { useWebsiteCoreAddresses } from '../../hooks/useWebsiteCoreAddresses'
import { withAccessControl } from '../../components/auth/withAccessControl'
import ScreenLoader from '../../components/layout/screens/ScreenLoader'
import { Banner } from '../../components/cards'
import { AppConnect } from '../../../types/AppConnect'
import { AppConnectStatus } from '../../../types/enums/AppConnectStatus'
import { AppConnectHero } from './AppConnectHero'
import { AppConnectPermissions } from './AppConnectPermissions'
import { usePermissionBalances } from './usePermissionBalances'
import type { OutletContext } from '../../types'

function AppConnectState (): React.JSX.Element {
  const { id } = useParams()
  const { currentWallet, currentNetwork } = useOutletContext<OutletContext>()

  return <AppConnectRequest key={[currentWallet, currentNetwork, id].join(':')} id={id} />
}

function AppConnectRequest ({ id }: { id: string | undefined }): React.JSX.Element {
  const extensionAPI = useExtensionAPI()
  const [request, loadRequest] = useAsyncState<AppConnect | null>(null, { initialLoading: true })

  useEffect(() => {
    void loadRequest(async () => {
      if (id == null) throw new Error('Connection ID is missing')
      return await extensionAPI.getAppConnect(id)
    })
  }, [id, extensionAPI, loadRequest])

  if (request.loading) {
    return <ScreenLoader />
  }

  const appConnect = request.data
  if (appConnect == null) {
    return (
      <div className='app-connect-screen screen-content gap-6'>
        <AppConnectHero title='Connection Request' />
        <Banner variant='error' message={request.error ?? 'Connection request not found'} />
        <Button colorScheme='lightBlue' size='xl' className='w-full mt-auto' onClick={() => window.close()}>
          Close
        </Button>
      </div>
    )
  }

  if (appConnect.status !== AppConnectStatus.pending) {
    const descriptions = {
      approved: 'This connection request has already been approved.',
      rejected: 'This connection request has already been cancelled.',
      error: 'This connection request could not be processed.'
    }

    return (
      <div className='app-connect-screen screen-content gap-6'>
        <AppConnectHero
          url={appConnect.url}
          title='Request already processed'
          description={descriptions[appConnect.status]}
        />
        <Button colorScheme='lightBlue' size='xl' className='w-full mt-auto' onClick={() => window.close()}>
          Close
        </Button>
      </div>
    )
  }

  return <AppConnectForm appConnect={appConnect} />
}

function AppConnectForm ({ appConnect }: { appConnect: AppConnect }): React.JSX.Element {
  const extensionAPI = useExtensionAPI()
  const { availableIdentities, identitiesLoaded, currentNetwork } = useOutletContext<OutletContext>()
  const [addresses, reloadAddresses] = useWebsiteCoreAddresses(true)
  const [pickedIdentities, setPickedIdentities] = useState<string[] | null>(null)
  const [pickedAddresses, setPickedAddresses] = useState<string[] | null>(null)
  const [processingStatus, setProcessingStatus] = useState<'approving' | 'cancelling' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const identityOptions = identitiesLoaded ? availableIdentities.map(identity => identity.identifier) : []
  const { coreBalances, identityBalances } = usePermissionBalances(addresses.data, identityOptions, currentNetwork)
  const identities = identityOptions.filter(identity => pickedIdentities?.includes(identity) ?? true)
  const selectedAddresses = (addresses.data ?? []).filter(address => pickedAddresses?.includes(address) ?? true)
  const busy = processingStatus != null
  const addressesPending = addresses.loading && pickedAddresses == null
  const hasSelection = identities.length > 0 || selectedAddresses.length > 0
  const canConnect = !busy && identitiesLoaded && !addressesPending && hasSelection

  const decide = async (approve: boolean): Promise<void> => {
    if (busy || (approve && !canConnect)) return

    setProcessingStatus(approve ? 'approving' : 'cancelling')
    setError(null)
    try {
      if (approve) {
        await extensionAPI.approveAppConnect(appConnect.id, identities, selectedAddresses)
      } else {
        await extensionAPI.rejectAppConnect(appConnect.id)
      }
      window.close()
    } catch (error) {
      console.log('Connection decision failed:', error)
      setError(approve ? 'Could not approve the connection. Try again.' : 'Could not cancel the connection. Try again.')
      setProcessingStatus(null)
    }
  }

  return (
    <div className='app-connect-screen screen-content gap-3'>
      <AppConnectHero
        url={appConnect.url}
        title='Connection Request'
      />

      <AppConnectPermissions
        identities={identityOptions}
        identitiesLoaded={identitiesLoaded}
        identityBalances={identityBalances}
        selectedIdentities={identities}
        onIdentitiesChange={setPickedIdentities}
        addresses={addresses}
        coreBalances={coreBalances}
        addressesSkipped={addresses.loading && !addressesPending}
        selectedAddresses={selectedAddresses}
        onAddressesChange={setPickedAddresses}
        reloadAddresses={reloadAddresses}
        onSkipAddresses={addressesPending && identities.length > 0 ? () => setPickedAddresses([]) : undefined}
        disabled={busy}
      />

      {error != null && <Banner variant='error' message={error} />}

      <Text size='xs' weight='medium' dim className='text-center'>
        {identitiesLoaded && !addressesPending && !hasSelection ? 'Choose at least one identity or L1 address to connect' : 'Only connect to websites you trust'}
      </Text>

      <div className='flex gap-2.5 mt-auto'>
        <Button
          colorScheme='lightBlue'
          size='xl'
          className='flex-1'
          disabled={busy}
          onClick={() => { void decide(false) }}
        >
          {processingStatus === 'cancelling' ? 'Cancelling...' : 'Cancel'}
        </Button>
        <Button
          colorScheme='brand'
          size='xl'
          className='flex-1'
          disabled={!canConnect}
          onClick={() => { void decide(true) }}
        >
          {processingStatus === 'approving' ? 'Connecting...' : 'Connect'}
        </Button>
      </div>
    </div>
  )
}

export default withAccessControl(AppConnectState)
