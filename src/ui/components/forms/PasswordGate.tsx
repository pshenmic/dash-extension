import React, { useState } from 'react'
import { Text, Button } from 'dash-ui-kit/react'
import { PasswordField } from './PasswordField'

interface PasswordGateProps {
  description?: string
  submitLabel?: string
  pendingLabel?: string
  isPending?: boolean
  compact?: boolean
  buttonClassName?: string
  autoFocus?: boolean
  onSubmit: (password: string) => Promise<string | null>
  onCancel?: () => void
}

export const PasswordGate: React.FC<PasswordGateProps> = ({
  description,
  submitLabel = 'Confirm',
  pendingLabel = 'Loading...',
  isPending = false,
  compact = false,
  buttonClassName = compact ? '!min-h-0' : '',
  autoFocus = true,
  onSubmit,
  onCancel
}) => {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const buttonClasses = `flex-1 ${buttonClassName}`

  const handleSubmit = async (): Promise<void> => {
    if (password === '') {
      setError('Password must be provided')
      return
    }

    setError(null)
    const submitError = await onSubmit(password)

    if (submitError != null) {
      setError(submitError)
      return
    }

    setPassword('')
  }

  return (
    <div className='flex flex-col gap-3'>
      {description != null && (
        <Text size='sm' dim>{description}</Text>
      )}
      <PasswordField
        size={compact ? 'md' : undefined}
        inputClassName={compact ? 'min-h-14' : undefined}
        value={password}
        onChange={(value) => { setPassword(value); setError(null) }}
        error={error}
        autoFocus={autoFocus}
      />
      <div className='flex gap-2'>
        {onCancel != null && (
          <Button
            colorScheme='lightGray'
            size={compact ? 'sm' : undefined}
            className={buttonClasses}
            onClick={onCancel}
            disabled={isPending}
          >
            Cancel
          </Button>
        )}
        <Button
          colorScheme='brand'
          size={compact ? 'sm' : undefined}
          className={buttonClasses}
          onClick={() => { void handleSubmit() }}
          disabled={isPending}
        >
          {isPending ? pendingLabel : submitLabel}
        </Button>
      </div>
    </div>
  )
}
