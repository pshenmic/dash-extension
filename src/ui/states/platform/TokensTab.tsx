import React, { useRef, useState } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Button, Dialog, PlusIcon, Text } from 'dash-ui-kit/react'
import { PLATFORM_EXPLORER_URLS } from '../../../constants'
import { BalanceActions, Skeleton, TextSkeleton } from '../../components/common'
import { ShieldedTokenLookup } from '../../components/addresses'
import { useOpenSendToken, type WalletIdentityData } from '../../hooks'
import type { OutletContext } from '../../types'
import { IncomingGate } from './IncomingGate'
import { PlatformTokenRow } from './PlatformTokenRow'
import type { PlatformIncoming } from './usePlatformIncoming'
import type { UsePlatformOverviewResult } from './usePlatformOverview'

interface TokensTabProps {
  hide: boolean
  onToggleHide: () => void
  overview: UsePlatformOverviewResult
  identities: WalletIdentityData[]
  loading: boolean
  totalsPending: boolean
  incoming: PlatformIncoming | null
  shieldedError: string | null
}

export function TokensTab ({ hide, onToggleHide, overview, identities, loading, totalsPending, incoming, shieldedError }: TokensTabProps): React.JSX.Element {
  const { currentNetwork } = useOutletContext<OutletContext>()
  const explorerBase = PLATFORM_EXPLORER_URLS[currentNetwork ?? 'testnet'].explorer
  const openSendToken = useOpenSendToken()
  const [expanded, setExpanded] = useState<string | null>(null)
  const [form, setForm] = useState<'incoming' | 'add' | null>(null)
  const addTrigger = useRef<HTMLButtonElement | null>(null)
  const { tokens, tokensIncomplete, reloadTokens } = overview
  const names = new Map(identities.map(identity => [identity.identifier, identity.names[0] ?? identity.label]))
  const close = (): void => {
    setForm(null)
    if (form === 'add') requestAnimationFrame(() => addTrigger.current?.focus())
  }
  const refresh = (): void => {
    if (incoming?.busy === true) return
    if (!loading && form !== 'incoming') reloadTokens()
    if (incoming != null) setForm(form === 'incoming' ? null : 'incoming')
  }

  return (
    <section className='flex flex-col gap-3' aria-label='Tokens'>
      <div className='flex items-center justify-between gap-2'>
        <Text size='xs' weight='medium' className='!text-xs !leading-none !tracking-[-0.03em] !text-dash-primary-dark-blue/35'>
          {totalsPending ? <TextSkeleton className='w-4' /> : tokens.length} {!totalsPending && tokens.length === 1 ? 'Token' : 'Tokens'}
        </Text>
        <div className='flex items-center gap-3'>
          {incoming != null && (
            <Button
              type='button'
              colorScheme='lightBlue'
              className='!h-[25px] !min-h-0 !rounded-lg !px-2 !py-2 !border-0 !normal-case gap-2.5 !text-xs'
              disabled={incoming.busy || form === 'incoming'}
              onClick={event => {
                addTrigger.current = event.currentTarget
                setForm('add')
              }}
            >
              <PlusIcon size={10} className='!text-dash-brand' />
              Add custom token
            </Button>
          )}
          <BalanceActions
            variant='subtle'
            hide={hide}
            onToggleHide={onToggleHide}
            onRefresh={refresh}
            loading={loading}
            refreshLabel={incoming == null ? 'Refresh tokens' : 'Check incoming shielded Dash and tokens'}
          />
        </div>
      </div>
      {incoming != null && form === 'incoming' && <IncomingGate incoming={incoming} onClose={close} />}
      {tokensIncomplete && (
        <Text size='xs' color='red'>
          Some token balances are missing.{' '}
          <button type='button' disabled={loading} className='cursor-pointer underline' onClick={reloadTokens}>Retry</button>
        </Text>
      )}
      {incoming != null && form !== 'incoming' && (incoming.tokenError || tokens.some(row => row.shielded !== undefined)) && (
        <Text size='xs' dim className='!text-xs'>
          {incoming.tokenError
            ? 'Refresh to retry loading saved shielded tokens.'
            : 'Refresh with your password to update shielded balances.'}
        </Text>
      )}
      {incoming != null && shieldedError != null && <Text size='xs' color='red'>Retry the shielded Dash check. {shieldedError}</Text>}
      {loading && tokens.length === 0 && <Skeleton className='h-16 w-full !rounded-[14px]' />}
      {!loading && tokens.length === 0 && !tokensIncomplete && incoming?.tokenError !== true && (
        <Text size='sm' dim>{incoming != null ? 'Add a custom token using the token ID from its sender.' : 'No tokens on your identities.'}</Text>
      )}
      <div className='flex flex-col gap-2.5 empty:hidden'>
        {tokens.map(row => (
          <PlatformTokenRow
            key={row.token.identifier}
            row={row}
            totalPending={totalsPending}
            explorerUrl={`${explorerBase}/token/${row.token.identifier}`}
            onSend={identityId => openSendToken(identityId, row.token.identifier)}
            names={names}
            hide={hide}
            expanded={expanded === row.token.identifier}
            onToggle={() => setExpanded(expanded === row.token.identifier ? null : row.token.identifier)}
          />
        ))}
      </div>
      {incoming != null && (
        <Dialog
          open={form === 'add'}
          onOpenChange={open => { if (!open && !incoming.busy) close() }}
          title='Add custom token'
          maxWidth='390px'
          horizontalMargin={15}
          className='max-h-[90vh] overflow-y-auto border-0'
          showCloseButton={!incoming.busy}
        >
          <ShieldedTokenLookup isLoading={incoming.busy} onLoad={async (password, id) => await incoming.load(password, id)} onClose={close} />
        </Dialog>
      )}
    </section>
  )
}
