import React from 'react'
import { CopyButton, Identifier, Text } from 'dash-ui-kit/react'
import type { AddressRequestCandidate } from '../../../types/AddressRequest'
import { CoreAddressChain } from '../../../types/enums/CoreAddressChain'
import { IconChip } from '../../components/common'
import { WebsitePermissionRow } from '../../components/websites/WebsitePermissionRow'
import { useHideBalance } from '../../hooks'
import { formatDuffs } from './formatDuffs'

export function ReceivingAddress ({ address }: { address: string }): React.JSX.Element {
  return (
    <div className='flex flex-col gap-2 rounded-3xl bg-dash-primary-dark-blue/[0.03] px-4 py-3'>
      <Text size='sm' weight='medium'>Receiving address</Text>
      <div className='flex min-w-0 items-center gap-2 rounded-xl bg-white px-3 py-2'>
        <Identifier highlight='both' size='sm' linesAdjustment={false} disableCopy className='min-w-0 flex-1 [overflow-wrap:anywhere]'>
          {address}
        </Identifier>
        <IconChip label='Copy address'>
          <CopyButton text={address} aria-label='Copy address' className='!bg-transparent !p-0 [&_svg]:!size-3.5' />
        </IconChip>
      </div>
    </div>
  )
}

interface SendingAddressSelectionProps {
  candidates: AddressRequestCandidate[]
  selected: AddressRequestCandidate[]
  onToggle: (address: string) => void
}

export function SendingAddressSelection ({ candidates, selected, onToggle }: SendingAddressSelectionProps): React.JSX.Element {
  const { hideBalance } = useHideBalance(true)
  const selectedAddresses = new Set(selected.map(candidate => candidate.address))
  const total = selected.reduce((sum, candidate) => sum + BigInt(candidate.balanceDuffs), 0n)

  return (
    <div className='flex min-h-0 min-w-0 flex-col gap-2 rounded-3xl bg-dash-primary-dark-blue/[0.03] px-4 py-3'>
      <Text size='sm' weight='medium' className='shrink-0'>Choose addresses to share</Text>
      <fieldset aria-label='Addresses to share' className='max-h-[11.5rem] min-h-14 min-w-0 overflow-y-auto rounded-xl bg-white p-1'>
        {candidates.map(({ address, balanceDuffs, chain }) => (
          <WebsitePermissionRow key={address} checked={selectedAddresses.has(address)} onChange={() => onToggle(address)}>
            <span className='flex min-w-0 flex-1 flex-col' title={address}>
              <Identifier highlight='both' size='xs' middleEllipsis='auto' disableCopy className='min-w-0'>{address}</Identifier>
              {chain === CoreAddressChain.change && <Text size='xs' dim>Wallet change</Text>}
            </span>
            {!hideBalance && (
              <Text size='xs' weight='medium' className='shrink-0 whitespace-nowrap text-right tabular-nums'>
                {formatDuffs(balanceDuffs)}
              </Text>
            )}
          </WebsitePermissionRow>
        ))}
      </fieldset>
      <div className='flex min-w-0 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1' role='status'>
        <Text size='xs' dim>{selected.length} selected</Text>
        {!hideBalance && <Text size='xs' weight='medium' className='tabular-nums'>{formatDuffs(total.toString())} total</Text>}
      </div>
    </div>
  )
}
