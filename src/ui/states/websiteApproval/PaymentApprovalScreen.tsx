import React from 'react'
import { Identifier } from 'dash-ui-kit/react'
import { PaymentRequestStatus } from '../../../types/enums/PaymentRequestStatus'
import type { GetPaymentRequestResponse } from '../../../types/messages/response/GetPaymentRequestResponse'
import type { PrivateAPIClient } from '../../../types'
import { SummaryRow } from '../../components/cards'
import ScreenLoader from '../../components/layout/screens/ScreenLoader'
import { useExtensionAPI } from '../../hooks'
import { ApprovalPanel, type ApprovalStatus } from './ApprovalPanel'
import { formatDuffs } from './formatDuffs'
import { PaymentConfirmation } from './PaymentConfirmation'
import type { ApprovalScreenProps } from './WebsiteApprovalRoute'
import { useApprovalRequest } from './useApprovalRequest'

const read = async (api: PrivateAPIClient, id: string): Promise<GetPaymentRequestResponse> => await api.getPaymentRequest(id)
const title = 'Review payment'

export default function PaymentApprovalScreen ({ id }: ApprovalScreenProps): React.JSX.Element {
  const api = useExtensionAPI()
  const { data, error, loading, refresh, setData } = useApprovalRequest(id, read)

  if (data == null) {
    return loading ? <ScreenLoader /> : <ApprovalPanel title={title} showLogo notice={error} refresh={refresh} />
  }

  const { request, sources, contextChanged } = data
  const { address, amountDuffs, feeDuffs, origin, status, transactions } = request
  const processing = status === PaymentRequestStatus.processing
  const signed = processing && transactions.length > 0
  const pending = status === PaymentRequestStatus.pending
  const reject = async (): Promise<void> => {
    const result = await api.rejectPaymentRequest(id)
    setData({ ...data, request: result.request })
  }

  const review = (
    <div className='flex flex-col gap-1.5'>
      <SummaryRow compact label='Recipient' value={<Identifier size='xs' linesAdjustment={false} className='min-w-0 break-all'>{address}</Identifier>} />
      <SummaryRow compact label='Amount' value={formatDuffs(amountDuffs)} />
    </div>
  )

  const approve = async (source: NonNullable<typeof request.source>, fee: string, password?: string): Promise<void> => {
    const result = await api.approvePaymentRequest(id, source, fee, password).catch(async error => {
      await refresh()
      throw error
    })
    setData({ ...data, request: result.request })
  }

  const rejection = status === PaymentRequestStatus.rejected
  const requestNotice = request.error === 'Payment was rejected by the user' && rejection ? null : request.error
  const notice = contextChanged && (pending || processing)
    ? 'Switch back to the wallet and network that received the request.'
    : error ?? requestNotice

  if (pending && !contextChanged && sources.length > 0) {
    return (
      <PaymentConfirmation
        title={title}
        id={id}
        origin={origin}
        sources={sources}
        notice={notice}
        refresh={refresh}
        reject={reject}
        approve={approve}
      >
        {review}
      </PaymentConfirmation>
    )
  }

  const resumeSource = request.source
  const resume = signed && !contextChanged && resumeSource != null && feeDuffs != null
    ? async () => { await approve(resumeSource, feeDuffs) }
    : undefined
  const statuses: Record<PaymentRequestStatus, ApprovalStatus | undefined> = {
    pending: undefined,
    processing: {
      label: signed ? 'Signed · may already be on the network' : 'Processing payment',
      color: 'blue'
    },
    completed: {
      label: request.result?.delivery === 'queued' ? 'Payment queued' : 'Payment sent',
      color: 'turquoise'
    },
    rejected: { label: 'Payment rejected', color: 'light-gray' },
    failed: { label: 'Payment failed', color: 'red' }
  }

  return (
    <ApprovalPanel
      title={title}
      showLogo
      origin={origin}
      notice={notice ?? (pending && sources.length === 0 ? 'No payment source is available for this recipient.' : null)}
      status={statuses[status]}
      approve={resume}
      approveLabel='Resume payment'
      approvingLabel='Sending…'
      needsPassword={false}
      reject={pending || (processing && !signed) ? reject : undefined}
      refresh={processing || (pending && contextChanged) ? refresh : undefined}
    >
      {review}
      {feeDuffs != null && <SummaryRow compact label='Network fee' value={formatDuffs(feeDuffs)} />}
    </ApprovalPanel>
  )
}
