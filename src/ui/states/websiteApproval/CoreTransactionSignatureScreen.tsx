import React from 'react'
import type { GetCoreTransactionSignatureResponse } from '../../../types/messages/response/GetCoreTransactionSignatureResponse'
import type { PrivateAPIClient } from '../../../types/PrivateAPIClient'
import { useExtensionAPI } from '../../hooks/useExtensionAPI'
import ScreenLoader from '../../components/layout/screens/ScreenLoader'
import { ApprovalPanel } from './ApprovalPanel'
import { CoreTransactionDetails } from './CoreTransactionDetails'
import { SignatureApproval } from './SignatureApproval'
import type { ApprovalScreenProps } from './WebsiteApprovalRoute'
import { useApprovalRequest } from './useApprovalRequest'

const read = async (api: PrivateAPIClient, id: string): Promise<GetCoreTransactionSignatureResponse> => await api.getCoreTransactionSignature(id)
const title = 'Sign transaction'

export default function CoreTransactionSignatureScreen ({ id }: ApprovalScreenProps): React.JSX.Element {
  const api = useExtensionAPI()
  const { data, error, loading, refresh, setData } = useApprovalRequest(id, read)

  if (data == null) {
    return loading ? <ScreenLoader /> : <ApprovalPanel title={title} showLogo notice={error} refresh={refresh} />
  }

  const { request, summary } = data

  return (
    <SignatureApproval
      title={title}
      showLogo={summary == null}
      request={request}
      approve={summary == null
        ? undefined
        : async password => { setData({ summary, request: await api.approveCoreTransactionSignature(id, password) }) }}
      reject={async () => { setData({ summary, request: await api.rejectCoreTransactionSignature(id) }) }}
      refresh={refresh}
    >
      {summary != null && <CoreTransactionDetails summary={summary} />}
    </SignatureApproval>
  )
}
