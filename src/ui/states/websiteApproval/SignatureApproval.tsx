import React from 'react'
import { useExtensionAPI } from '../../hooks/useExtensionAPI'
import { ApprovalPanel } from './ApprovalPanel'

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
  reject: () => Promise<void>
  refresh: () => Promise<void>
}

const statusText = {
  pending: undefined,
  approved: 'Signature sent to the requesting site.',
  rejected: 'Request rejected.',
  error: 'Signing failed.'
}

export function SignatureApproval ({ title, showLogo, request, children, approve, reject, refresh }: SignatureApprovalProps): React.JSX.Element {
  const api = useExtensionAPI()
  const pending = request.status === 'pending'

  return (
    <ApprovalPanel
      title={title}
      showLogo={showLogo}
      origin={request.origin}
      notice={request.error}
      status={statusText[request.status]}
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
      reject={pending ? reject : undefined}
    >
      {children}
    </ApprovalPanel>
  )
}
