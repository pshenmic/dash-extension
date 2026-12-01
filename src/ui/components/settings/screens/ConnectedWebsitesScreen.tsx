import React, { useState, useEffect } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Text, Button, WebIcon } from 'dash-ui-kit/react'
import { useExtensionAPI } from '../../../hooks/useExtensionAPI'
import { useAsyncState } from '../../../hooks/useAsyncState'
import { useWebsiteCoreAddresses } from '../../../hooks/useWebsiteCoreAddresses'
import { ConfirmDialog } from '../../controls'
import { Banner } from '../../cards'
import { ConnectedWebsiteItem } from '../../websites/ConnectedWebsiteItem'
import type { SettingsScreenProps } from '../types'
import type { AppConnect } from '../../../../types'
import { AppConnectStatus } from '../../../../types/enums/AppConnectStatus'
import type { OutletContext } from '../../../types'

interface ConfirmDialogState {
  open: boolean
  type: 'single' | 'all'
  websiteId?: string
  websiteName?: string
}

type WebsiteOperation = { type: 'saving', websiteId: string } | { type: 'disconnecting', websiteId?: string }

const EmptyListMessage = (): React.JSX.Element => (
  <div className='flex flex-col items-center gap-3 px-4 py-8 rounded-3xl bg-dash-primary-dark-blue/[0.03] text-center'>
    <div className='flex items-center justify-center size-12 rounded-full bg-white'>
      <WebIcon />
    </div>
    <div className='flex flex-col gap-1'>
      <Text size='sm' weight='medium'>No connected websites</Text>
      <Text size='xs' weight='medium' dim>When you connect to websites, they will appear here</Text>
    </div>
  </div>
)

export const ConnectedWebsitesScreen: React.FC<SettingsScreenProps> = () => {
  const { currentNetwork, currentWallet } = useOutletContext<OutletContext>()
  return <ConnectedWebsites key={[currentNetwork, currentWallet].join(':')} />
}

function ConnectedWebsites (): React.JSX.Element {
  const [connectedWebsites, loadConnectedWebsites, setConnectedWebsites] = useAsyncState<AppConnect[]>(null, { initialLoading: true })
  const [operation, setOperation] = useState<WebsiteOperation | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState>({ open: false, type: 'single' })
  const extensionAPI = useExtensionAPI()
  const { availableIdentities } = useOutletContext<OutletContext>()
  const walletIdentities = availableIdentities.map(identity => identity.identifier)
  const websites = connectedWebsites.data ?? []
  const [addresses, reloadAddresses] = useWebsiteCoreAddresses(websites.length > 0)
  const busy = operation != null

  useEffect(() => {
    void loadConnectedWebsites(async () => {
      const connections = await extensionAPI.getAllAppConnects()
      return connections.filter(connection => connection.status === AppConnectStatus.approved)
    })
  }, [extensionAPI, loadConnectedWebsites])

  const showDisconnectDialog = (websiteId: string): void => {
    const website = websites.find(d => d.id === websiteId)
    setConfirmDialog({
      open: true,
      type: 'single',
      websiteId,
      websiteName: (website != null) ? new URL(website.url).hostname : 'Unknown'
    })
  }

  const showDisconnectAllDialog = (): void => {
    setConfirmDialog({
      open: true,
      type: 'all'
    })
  }

  const handlePermissionChange = async (websiteId: string, type: 'identities' | 'addresses', values: string[]): Promise<void> => {
    if (busy) return
    setOperation({ type: 'saving', websiteId })
    setErrorMessage(null)

    try {
      if (type === 'identities') {
        await extensionAPI.setAppConnectIdentities(websiteId, values)
      } else {
        await extensionAPI.setAppConnectAddresses(websiteId, values)
      }
      setConnectedWebsites(websites.map(website => website.id === websiteId ? { ...website, [type]: values } : website))
    } catch (error) {
      console.warn('Failed to update website permissions:', error)
      setErrorMessage('Could not save website permissions. Try again.')
    } finally {
      setOperation(null)
    }
  }

  const handleConfirmDisconnect = async (): Promise<void> => {
    if (busy) return

    const websiteId = confirmDialog.type === 'single' ? confirmDialog.websiteId : undefined
    const toDisconnect = confirmDialog.type === 'all' ? websites : websites.filter(website => website.id === websiteId)
    if (toDisconnect.length === 0) return

    setOperation({ type: 'disconnecting', websiteId })
    setErrorMessage(null)

    let remaining = websites
    try {
      for (const website of toDisconnect) {
        await extensionAPI.removeAppConnectById(website.id)
        remaining = remaining.filter(connected => connected.id !== website.id)
        setConnectedWebsites(remaining)
      }
    } catch (error) {
      console.warn('Failed to disconnect website:', error)
      setErrorMessage('Could not finish disconnecting websites. Try again.')
    } finally {
      setOperation(null)
    }
  }

  return (
    <div className='flex flex-col gap-4 min-h-full'>
      <Text size='xs' weight='medium' dim>
        Manage the identities and L1 addresses you share with each website.
      </Text>

      <div className='flex flex-col gap-2.5'>
        {connectedWebsites.loading && <Text size='sm' dim>Loading websites...</Text>}
        {connectedWebsites.data != null && websites.length === 0 && <EmptyListMessage />}
        {websites.length > 0 && addresses.loading && <Text size='xs' dim>Loading L1 addresses...</Text>}
        {websites.length > 0 && addresses.error != null && (
          <div className='flex flex-wrap items-center gap-2'>
            <Text size='xs' dim>Could not load L1 addresses</Text>
            <Button size='sm' colorScheme='lightBlue' disabled={busy} onClick={reloadAddresses}>Retry</Button>
          </div>
        )}
        {(errorMessage != null || connectedWebsites.error != null) && (
          <Banner variant='error' message={errorMessage ?? connectedWebsites.error ?? ''} className='break-all' />
        )}
        {websites.map(website => (
          <ConnectedWebsiteItem
            key={website.id}
            website={website}
            walletIdentities={walletIdentities}
            walletAddresses={addresses.data}
            isDisconnecting={operation?.type === 'disconnecting' && (operation.websiteId == null || operation.websiteId === website.id)}
            isSaving={operation?.type === 'saving' && operation.websiteId === website.id}
            disabled={busy}
            onDisconnect={showDisconnectDialog}
            onPermissionChange={(websiteId, type, values) => { void handlePermissionChange(websiteId, type, values) }}
          />
        ))}
      </div>

      {websites.length > 0 &&
        <div className='mt-auto shrink-0 pt-2'>
          <Button
            colorScheme='lightBlue'
            size='xl'
            className='w-full'
            onClick={showDisconnectAllDialog}
            disabled={busy}
          >
            {operation?.type === 'disconnecting' && operation.websiteId == null ? 'Disconnecting...' : 'Disconnect All'}
          </Button>
        </div>}

      <ConfirmDialog
        open={confirmDialog.open}
        onOpenChange={(open) => setConfirmDialog(prev => ({ ...prev, open }))}
        title={confirmDialog.type === 'single' ? 'Disconnect Website' : 'Disconnect Websites'}
        message={
          confirmDialog.type === 'single'
            ? `Are you sure you want to disconnect ${confirmDialog.websiteName ?? 'this website'}? This will revoke its access to your wallet.`
            : `Are you sure you want to disconnect ${websites.length} connected websites? This will revoke their access to your wallet.`
        }
        confirmText='Disconnect'
        cancelText='Cancel'
        onConfirm={() => { void handleConfirmDisconnect() }}
      />
    </div>
  )
}
