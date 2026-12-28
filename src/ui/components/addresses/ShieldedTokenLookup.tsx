import React, { useState } from 'react'
import { Button, Input, Text } from 'dash-ui-kit/react'
import { PasswordGate } from '../forms'

interface ShieldedTokenLookupProps {
  isLoading: boolean
  onLoad: (password: string, tokenId: string) => Promise<string | null>
  onClose?: () => void
}

export function ShieldedTokenLookup ({ isLoading, onLoad, onClose }: ShieldedTokenLookupProps): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false)
  const [tokenId, setTokenId] = useState('')
  const byIdOnly = onClose != null
  const close = (): void => {
    setIsOpen(false)
    onClose?.()
  }

  if (!byIdOnly && !isOpen) {
    return (
      <Button
        type='button'
        colorScheme='lightBlue'
        className='!h-auto !min-h-0 !rounded-xl !py-2 !px-6'
        onClick={() => setIsOpen(true)}
      >
        <Text size='sm' weight='medium' className='!text-dash-brand'>
          Manage shielded tokens
        </Text>
      </Button>
    )
  }

  return (
    <div className='flex flex-col gap-2'>
      <Text size='sm' dim>
        {byIdOnly ? 'Enter the token ID and your password to save this shielded token in your wallet.' : 'Enter a token ID to add a custom shielded token. Leave it blank to check saved balances.'}
      </Text>
      <Input
        size='md'
        className='min-h-14'
        aria-label='Token ID'
        autoFocus={byIdOnly}
        placeholder={byIdOnly ? 'Token ID' : 'Token ID (optional)'}
        value={tokenId}
        disabled={isLoading}
        onChange={event => setTokenId(event.target.value)}
      />
      <PasswordGate
        compact
        buttonClassName={byIdOnly ? '!min-h-14' : undefined}
        autoFocus={!byIdOnly}
        submitLabel={byIdOnly || tokenId.trim() !== '' ? 'Add token' : 'Check balances'}
        isPending={isLoading}
        onCancel={close}
        onSubmit={async password => {
          if (byIdOnly && tokenId.trim() === '') return 'Enter the token ID to add this token.'
          const error = await onLoad(password, tokenId.trim())
          if (error == null) {
            setTokenId('')
            close()
          }
          return error
        }}
      />
    </div>
  )
}
