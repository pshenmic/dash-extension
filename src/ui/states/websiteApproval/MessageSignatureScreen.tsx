import React from 'react'
import { Identifier, Text } from 'dash-ui-kit/react'
import type { MessageSignature } from '../../../types/MessageSignature'
import type { PrivateAPIClient } from '../../../types'
import { MessageSignatureStatus } from '../../../types/enums/MessageSignatureStatus'
import { useExtensionAPI } from '../../hooks'
import { SummaryRow } from '../../components/cards'
import ScreenLoader from '../../components/layout/screens/ScreenLoader'
import { ApprovalPanel } from './ApprovalPanel'
import { SignatureApproval } from './SignatureApproval'
import type { ApprovalScreenProps } from './WebsiteApprovalRoute'
import { useApprovalRequest } from './useApprovalRequest'

const read = async (api: PrivateAPIClient, id: string): Promise<MessageSignature> => await api.getMessageSignature(id)
const title = 'Sign message'

export default function MessageSignatureScreen ({ id }: ApprovalScreenProps): React.JSX.Element {
  const api = useExtensionAPI()
  const { data, error, loading, refresh, setData } = useApprovalRequest(id, read)

  if (data == null) {
    return loading ? <ScreenLoader /> : <ApprovalPanel title={title} notice={error} refresh={refresh} />
  }

  return (
    <SignatureApproval
      title={title}
      showLogo
      request={data}
      approve={async password => {
        const signed = await api.approveMessageSignature(id, password)
        setData(signed)
        if (signed.status === MessageSignatureStatus.approved && signed.signature != null) window.close()
      }}
      cancel={async () => { setData(await api.rejectMessageSignature(id)) }}
      refresh={refresh}
    >
      <SummaryRow label='Signing address' value={<Identifier size='xs' className='min-w-0 break-all' linesAdjustment={false}>{data.address}</Identifier>} />
      <section className='flex flex-col gap-2'>
        <Text as='h2' size='sm' weight='medium'>Message</Text>
        <pre dir='auto' tabIndex={0} aria-label='Message to sign' className='max-h-28 overflow-auto whitespace-pre-wrap [overflow-wrap:anywhere] rounded-xl bg-dash-primary-dark-blue/5 dark:bg-white/5 px-3 py-3 text-sm'>{data.message}</pre>
      </section>
    </SignatureApproval>
  )
}
