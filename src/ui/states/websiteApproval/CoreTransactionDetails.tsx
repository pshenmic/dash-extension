import React from 'react'
import { Identifier, Text } from 'dash-ui-kit/react'
import type { CoreTransactionSummary } from '../../../types/CoreTransactionSignature'
import { SummaryRow } from '../../components/cards'
import { formatDuffs } from './formatDuffs'

export function CoreTransactionDetails ({ summary }: { summary: CoreTransactionSummary }): React.JSX.Element {
  return (
    <>
      <SummaryRow label='Network fee' value={formatDuffs(summary.feeDuffs)} className='py-2.5' />
      <section className='flex flex-col gap-1.5'>
        <div className='flex items-center justify-between gap-2'>
          <Text as='h2' size='sm' weight='medium'>Outputs ({summary.recipients.length})</Text>
          <Text size='xs' dim>{formatDuffs(summary.sentDuffs)} total</Text>
        </div>
        {summary.recipients.map(({ address, amountDuffs, ours }, index) => (
          <div key={index} className='flex flex-col gap-0.5 rounded-xl bg-dash-primary-dark-blue/5 dark:bg-white/5 px-3 py-2'>
            <div className='flex items-center justify-between gap-2'>
              <Text size='xs' dim>{ours ? 'Your wallet' : address == null ? 'Output without a standard address' : 'Recipient'}</Text>
              <Text size='xs' weight='medium'>{formatDuffs(amountDuffs)}</Text>
            </div>
            {address != null && <Identifier size='xs' linesAdjustment={false} className='min-w-0 break-all'>{address}</Identifier>}
          </div>
        ))}
      </section>
      <details className='text-sm'>
        <summary className='cursor-pointer py-1'>Inputs ({summary.sources.length}) · {formatDuffs(summary.spentDuffs)}</summary>
        <ul className='flex flex-col gap-2'>
          {summary.sources.map(({ address, txid, vout, amountDuffs }, index) => (
            <li key={index} className='flex flex-col gap-1 rounded-xl bg-dash-primary-dark-blue/5 dark:bg-white/5 p-3'>
              <Identifier size='xs' linesAdjustment={false} className='min-w-0 break-all'>{address}</Identifier>
              <Text size='xs' dim className='break-all'>{txid}:{vout}</Text>
              <Text size='sm' weight='medium'>{formatDuffs(amountDuffs)}</Text>
            </li>
          ))}
        </ul>
      </details>
      <Text size='xs' dim>The requesting site receives the signed transaction and decides when to broadcast it.</Text>
    </>
  )
}
