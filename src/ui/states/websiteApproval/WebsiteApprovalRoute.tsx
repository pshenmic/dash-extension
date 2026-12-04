import React from 'react'
import { useOutletContext, useParams } from 'react-router-dom'
import { withAccessControl } from '../../components/auth/withAccessControl'
import type { OutletContext } from '../../types'
import { ApprovalPanel } from './ApprovalPanel'

export interface ApprovalScreenProps {
  id: string
}

interface WebsiteApprovalRouteProps {
  Screen: React.ComponentType<ApprovalScreenProps>
}

function WebsiteApprovalRoute ({ Screen }: WebsiteApprovalRouteProps): React.JSX.Element {
  const { id } = useParams()
  const { currentWallet, currentNetwork } = useOutletContext<OutletContext>()

  if (id == null) {
    return <ApprovalPanel title='Request unavailable' notice='The request ID is missing.' />
  }

  return <Screen key={JSON.stringify([id, currentWallet, currentNetwork])} id={id} />
}

export default withAccessControl(WebsiteApprovalRoute)
