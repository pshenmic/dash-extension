import React, { useRef, useState } from 'react'
import { Badge, Button, Text } from 'dash-ui-kit/react'
import { Banner } from '../../components/cards'
import { PasswordField } from '../../components/forms'
import { TitleBlock } from '../../components/layout/TitleBlock'
import { WebsiteRequestHero } from '../../components/websites/WebsiteRequestHero'

const statusTextClasses = {
  blue: 'text-blue-800',
  'light-gray': 'text-dash-primary-dark-blue',
  red: 'text-red-800',
  turquoise: 'text-emerald-800'
}

export interface ApprovalStatus {
  label: string
  color: keyof typeof statusTextClasses
  visuallyHidden?: boolean
}

interface ApprovalPanelProps {
  title: string
  showLogo?: boolean
  websiteHero?: boolean
  fitDetails?: boolean
  description?: React.ReactNode
  origin?: string
  notice?: string | null
  status?: ApprovalStatus
  centerStatus?: boolean
  children?: React.ReactNode
  centeredContent?: React.ReactNode
  approve?: (password: string) => Promise<void>
  approveLabel?: string
  approvingLabel?: string
  approvalDisabled?: boolean
  needsPassword?: boolean
  cancel?: () => Promise<void>
  cancelLabel?: 'Cancel' | 'Close'
  refresh?: () => Promise<void>
}

export function ApprovalPanel ({
  title, showLogo, websiteHero, fitDetails = false, description, origin, notice, status, centerStatus, children, centeredContent, approve, approveLabel = 'Approve',
  approvingLabel = 'Approving…', approvalDisabled = false, needsPassword = true, cancel, cancelLabel = 'Cancel', refresh
}: ApprovalPanelProps): React.JSX.Element {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [action, setAction] = useState<'approve' | 'cancel' | 'refresh' | null>(null)
  const busyRef = useRef(false)
  const busy = action != null
  const canApprove = approve != null && !approvalDisabled && (!needsPassword || password.length > 0)
  const statusHidden = status == null || status.visuallyHidden === true
  const statusCentered = centerStatus === true && !statusHidden
  const pinFooter = websiteHero === true || fitDetails

  const run = async (type: NonNullable<typeof action>, execute: () => Promise<void>): Promise<void> => {
    if (busyRef.current) return

    busyRef.current = true
    setAction(type)
    setError(null)
    setPassword('')

    try {
      await execute()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The request could not be processed.')
    } finally {
      busyRef.current = false
      setAction(null)
    }
  }

  const submit = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault()
    if (canApprove) void run('approve', async () => { await approve(password) })
  }

  const content = (
    <>
      {websiteHero === true
        ? (
          <div className='shrink-0'>
            <WebsiteRequestHero title={title} url={origin} description={description} compactOnShortViewport={fitDetails} />
          </div>
          )
        : (
          <div className='flex flex-col gap-1'>
            <TitleBlock variant='screen' title={title} showLogo={showLogo} logoSize='2rem' />
            {origin != null && <Text size='sm' className='[overflow-wrap:anywhere]' dim>Requested by {origin}</Text>}
          </div>
          )}

      {children != null && (
        <fieldset disabled={busy} className={`min-w-0 ${fitDetails ? 'flex min-h-[8.5rem] flex-col' : ''}`}>
          <div className={`flex flex-col gap-2 ${fitDetails ? 'min-h-0' : ''}`}>{children}</div>
        </fieldset>
      )}

      <div className={statusCentered ? 'flex min-w-0 grow flex-col justify-center gap-2' : 'contents'}>
        <div role='status' className={statusHidden ? 'sr-only' : `max-w-full ${statusCentered ? 'self-center text-center' : 'self-start'}`}>
          {status != null && (status.visuallyHidden === true
            ? status.label
            : (
              <Badge color={status.color} variant='flat' size='xs' shape='pill' className='max-w-full whitespace-normal !px-3 !py-1.5'>
                <span className={statusTextClasses[status.color]}>{status.label}</span>
              </Badge>
              ))}
        </div>
        {(error ?? notice) != null && (
          <Banner variant='error' message={error ?? notice ?? ''} />
        )}
      </div>
      {centeredContent != null && (
        <div className='flex min-w-0 grow flex-col justify-center gap-2'>{centeredContent}</div>
      )}
    </>
  )

  return (
    <form
      className={`screen-content website-approval-form min-w-0 ${fitDetails ? 'gap-2' : 'gap-3'} ${pinFooter ? 'min-h-0 flex-1' : 'shrink-0'}`}
      onSubmit={submit}
      aria-busy={busy}
    >
      {pinFooter && !fitDetails
        ? <div className='flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto [&>*]:shrink-0'>{content}</div>
        : content}
      <div className='mt-auto flex shrink-0 flex-col gap-3'>
        {approve != null && needsPassword && !approvalDisabled && (
          <fieldset disabled={busy} className='min-w-0 shrink-0'>
            <PasswordField value={password} onChange={setPassword} />
          </fieldset>
        )}
        <div className='flex flex-wrap gap-2.5'>
          <Button
            type='button' size='xl' colorScheme='lightBlue' className='flex-1' disabled={busy} onClick={() => {
              if (cancel == null) window.close()
              else {
                void run('cancel', async () => {
                  await cancel()
                  window.close()
                })
              }
            }}
          >
            {cancel == null ? 'Close' : action === 'cancel' ? 'Cancelling…' : cancelLabel}
          </Button>
          {refresh != null && (
            <Button type='button' size='xl' colorScheme='lightBlue' className='flex-1' disabled={busy} onClick={() => { void run('refresh', refresh) }}>
              {action === 'refresh' ? 'Refreshing…' : 'Refresh'}
            </Button>
          )}
          {approve != null && (
            <Button type='submit' size='xl' colorScheme='brand' className='flex-1' disabled={busy || !canApprove}>
              {action === 'approve' ? approvingLabel : approveLabel}
            </Button>
          )}
        </div>
      </div>
    </form>
  )
}
