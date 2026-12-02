import React from 'react'
import { useExtensionAPI } from '../../hooks'
import { ApprovalPanel, type ApprovalStatus } from './ApprovalPanel'

interface SignatureRequest {
  origin: string
  status: 'pending' | 'approved' | 'rejected' | 'error'
  error: string | null
}

interface SignatureApprovalProps {
  title: string
  showLogo?: boolean
  request: SignatureRequest
  children: React.ReactNode
  approve?: (password: string) => Promise<void>
  cancel: () => Promise<void>
  refresh: () => Promise<void>
}

const statuses: Record<SignatureRequest['status'], ApprovalStatus | undefined> = {
  pending: undefined,
  approved: { label: 'Signature sent to the requesting site', color: 'turquoise' },
  rejected: { label: 'Request cancelled', color: 'light-gray' },
  error: { label: 'Signing failed', color: 'red' }
}

export function SignatureApproval ({ title, showLogo, request, children, approve, cancel, refresh }: SignatureApprovalProps): React.JSX.Element {
  const api = useExtensionAPI()
  const pending = request.status === 'pending'

  return (
    <ApprovalPanel
      title={title}
      showLogo={showLogo}
      origin={request.origin}
      notice={request.error}
      status={statuses[request.status]}
      centerStatus={!pending}
      approve={pending && approve != null
        ? async password => {
          const { success } = await api.checkPassword(password)
          if (!success) throw new Error('Invalid password')

          await approve(password).catch(async error => {
            await refresh()
            throw error
          })
        }
        : undefined}
      approveLabel='Sign'
      approvingLabel='Signing…'
      cancel={pending
        ? async () => {
          await cancel().catch(async error => {
            await refresh()
            throw error
          })
        }
        : undefined}
      cancelLabel={approve == null ? 'Close' : 'Cancel'}
    >
      {children}
    </ApprovalPanel>
  )
}
