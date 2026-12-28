import React from 'react'
import { Button, DocumentIcon, CopyIcon, ExternalLinkIcon, ValueCard, Text, Identifier } from 'dash-ui-kit/react'
import { PLATFORM_EXPLORER_URLS } from '../../../constants'
import { copyToClipboard } from '../../../utils'
import type { ValueCardProps } from 'dash-ui-kit/react'
import type { NetworkType } from '../../../types'

interface TransactionHashBlockProps {
  hash: string
  network: NetworkType
  variant?: 'full' | 'compact'
  showHeader?: boolean
  showExplorerLink?: boolean
  showActions?: boolean
  label?: string
  shadow?: boolean
  compactSpacing?: boolean
  className?: string
  colorScheme?: ValueCardProps['colorScheme']
  // Overrides the Platform explorer link, e.g. for a Core transaction.
  explorerUrl?: string
}

export default function TransactionHashBlock ({
  hash,
  network,
  variant = 'full',
  showHeader = true,
  showExplorerLink = true,
  label = 'Hash',
  showActions = true,
  shadow = false,
  compactSpacing = false,
  className = '',
  colorScheme = 'white',
  explorerUrl
}: TransactionHashBlockProps): React.JSX.Element {
  const isFull = variant === 'full'
  const openExplorer = (): void => {
    window.open(explorerUrl ?? `${PLATFORM_EXPLORER_URLS[network].explorer}/transaction/${hash}`, '_blank', 'noopener,noreferrer')
  }

  return (
    <ValueCard colorScheme={colorScheme} border={false} size='xl' className={`${shadow ? 'dash-shadow-lg ' : ''}flex-col items-start ${compactSpacing ? 'gap-3 !py-3' : 'gap-4'} ${className}`}>
      {showHeader && (
        <div className='flex items-center gap-2'>
          <div className='flex items-center justify-center h-[1.875rem] w-[1.875rem] rounded-full bg-dash-primary-dark-blue/[0.03]'>
            <DocumentIcon size={16} className='!text-dash-brand' />
          </div>
          <Text size='sm'>{label}</Text>
        </div>
      )}
      <div className={`flex justify-between gap-2${isFull ? '' : ' w-full min-w-0'}`}>
        <Identifier
          weight='medium'
          highlight='both'
          middleEllipsis={isFull ? undefined : 'auto'}
          linesAdjustment={isFull ? false : undefined}
          className={isFull ? 'flex-grow' : 'min-w-0 flex-1'}
        >
          {hash}
        </Identifier>
        {/* Buttons */}
        {showActions &&
          <div className='flex items-center gap-2 flex-shrink-0'>
            {showExplorerLink && (
              <Button
                type='button'
                aria-label='View in explorer'
                title='View in explorer'
                colorScheme='lightGray'
                size='sm'
                className='!min-h-0 !p-1 w-[1.25rem] h-[1.25rem] rounded-[0.25rem]'
                onClick={openExplorer}
              >
                <ExternalLinkIcon size={14} className='!text-dash-primary-dark-blue/70 flex-shrink-0' />
              </Button>
            )}
            <Button
              type='button'
              aria-label='Copy transaction hash'
              colorScheme='lightGray'
              size='sm'
              className='!min-h-0 !p-1 w-[1.25rem] h-[1.25rem] rounded-[0.25rem]'
              onClick={() => { copyToClipboard(hash) }}
            >
              <CopyIcon size={14} className='!text-dash-primary-dark-blue/70 flex-shrink-0 -mr-1' />
            </Button>
          </div>}
      </div>
    </ValueCard>
  )
}
