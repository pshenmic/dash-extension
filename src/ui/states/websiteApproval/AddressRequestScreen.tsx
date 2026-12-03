import React, { useState } from 'react'
import { Text } from 'dash-ui-kit/react'
import type { PrivateAPIClient } from '../../../types'
import type { AddressRequest } from '../../../types/AddressRequest'
import { AddressRequestStatus } from '../../../types/enums/AddressRequestStatus'
import { AddressRequestType } from '../../../types/enums/AddressRequestType'
import { CoreAddressChain } from '../../../types/enums/CoreAddressChain'
import type { GetAddressRequestResponse } from '../../../types/messages/response/GetAddressRequestResponse'
import ScreenLoader from '../../components/layout/screens/ScreenLoader'
import { useExtensionAPI } from '../../hooks'
import { ReceivingAddress, SendingAddressSelection } from './AddressRequestDetails'
import { ApprovalPanel, type ApprovalStatus } from './ApprovalPanel'
import { useApprovalRequest } from './useApprovalRequest'
import type { ApprovalScreenProps } from './WebsiteApprovalRoute'

const statuses: Record<AddressRequestStatus, ApprovalStatus | undefined> = {
  pending: undefined,
  approved: { label: 'Address request approved', color: 'turquoise' },
  rejected: { label: 'Address request declined', color: 'light-gray' },
  error: { label: 'Address request failed', color: 'red' }
}

const read = async (api: PrivateAPIClient, id: string): Promise<GetAddressRequestResponse> => await api.getAddressRequest(id)

function requestNotice (message: string | null): string | null {
  if (message?.startsWith('Core xpub is not initialized') === true) {
    return 'Use a seed phrase wallet to share L1 addresses. If one is already selected, lock and unlock it again.'
  }
  if (message != null && /^Address request .+ not found$/.test(message)) {
    return 'Ask the site to request an address again. This request is unavailable or has expired.'
  }
  return message
}

export default function AddressRequestScreen ({ id }: ApprovalScreenProps): React.JSX.Element {
  const api = useExtensionAPI()
  const { data, loading, error, refresh, setData } = useApprovalRequest(id, read)
  const [picked, setPicked] = useState<string[]>([])

  if (data == null) {
    return loading
      ? <ScreenLoader />
      : <ApprovalPanel title='Address Request' websiteHero notice={requestNotice(error)} refresh={refresh} />
  }

  const { request, candidates } = data
  const pending = request.status === AddressRequestStatus.pending
  const receiving = request.type === AddressRequestType.receive
  const receivingAddress = receiving && candidates?.length === 1 && candidates[0].chain === CoreAddressChain.receiving
    ? candidates[0].address
    : undefined
  const selected = candidates?.filter(({ address }) => picked.includes(address)) ?? []
  const addresses = receiving ? (receivingAddress == null ? [] : [receivingAddress]) : selected.map(({ address }) => address)
  const toggle = (address: string): void => {
    setPicked(previous => previous.includes(address) ? previous.filter(value => value !== address) : [...previous, address])
  }
  const decide = async (action: () => Promise<AddressRequest>): Promise<void> => {
    const result = await action().catch(async (error: unknown) => {
      await refresh()
      if (!(error instanceof Error)) throw error
      throw new Error(requestNotice(error.message) ?? error.message)
    })
    setData({ request: result, candidates: null })
  }
  const notice = pending || request.status === AddressRequestStatus.error
    ? requestNotice(error ?? request.error)
    : null
  const unavailableReceivingAddress = pending && receiving && candidates != null && receivingAddress == null
  const sendingCandidates = pending && !receiving && candidates != null && candidates.length > 0 ? candidates : null

  return (
    <ApprovalPanel
      key={request.status}
      title={receiving ? 'Receive Address Request' : 'Send Address Request'}
      websiteHero
      fitDetails={sendingCandidates != null}
      origin={request.origin}
      description={pending
        ? receiving
          ? 'Share an address where this site can send you DASH.'
          : 'Share addresses the site can use to prepare a DASH transaction for your approval.'
        : undefined}
      status={statuses[request.status]}
      centerStatus
      notice={notice ?? (unavailableReceivingAddress ? 'Ask the site to request an address again. A receiving address is unavailable.' : null)}
      approve={pending
        ? async () => {
          await decide(async () => await api.approveAddressRequest(id, addresses))
          window.close()
        }
        : undefined}
      approveLabel={receiving || addresses.length === 1 ? 'Share address' : 'Share addresses'}
      approvingLabel='Sharing…'
      approvalDisabled={loading || error != null || addresses.length === 0}
      needsPassword={false}
      cancel={pending ? async () => { await decide(async () => await api.rejectAddressRequest(id)) } : undefined}
      refresh={pending && (error != null || candidates == null) ? refresh : undefined}
    >
      {pending && receivingAddress != null && <ReceivingAddress address={receivingAddress} />}
      {pending && !receiving && candidates != null && (sendingCandidates != null
        ? <SendingAddressSelection candidates={sendingCandidates} selected={selected} onToggle={toggle} />
        : <Text size='sm' dim className='text-center'>Add DASH to this wallet before sharing a sending address.</Text>)}
    </ApprovalPanel>
  )
}
