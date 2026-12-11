import React, { useState } from 'react'
import { Button, Input, Text } from 'dash-ui-kit/react'
import { PasswordGate } from '../forms'

interface ShieldedTokenLookupProps {
  isLoading: boolean
  onLoad: (password: string, tokenId: string) => Promise<string | null>
}

export function ShieldedTokenLookup ({ isLoading, onLoad }: ShieldedTokenLookupProps): React.JSX.Element {
  const [isOpen, setIsOpen] = useState(false)
  const [tokenId, setTokenId] = useState('')

  if (!isOpen) {
    return <Button colorScheme='lightBlue' onClick={() => setIsOpen(true)}>Find shielded tokens</Button>
  }

  return (
    <div className='flex flex-col gap-3'>
      <Text size='sm' dim>Enter a token ID to find an incoming token and keep it in your wallet. Leave it blank to check known tokens.</Text>
      <Input
        aria-label='Token ID'
        placeholder='Token ID (optional)'
        value={tokenId}
        disabled={isLoading}
        onChange={event => setTokenId(event.target.value)}
      />
      <PasswordGate
        submitLabel='Check balances'
        isPending={isLoading}
        onCancel={() => setIsOpen(false)}
        onSubmit={async password => {
          const error = await onLoad(password, tokenId.trim())
          if (error == null) {
            setTokenId('')
            setIsOpen(false)
          }
          return error
        }}
      />
    </div>
  )
}
