import React, { useCallback, useEffect, useState } from 'react'
import { Text } from 'dash-ui-kit/react'
import type { PaymentSourceType } from '../../../types/PaymentRequest'
import type { EstimatePaymentRequestResponse } from '../../../types/messages/response/EstimatePaymentRequestResponse'
import { SummaryRow } from '../../components/cards'
import { useAsyncState, useExtensionAPI } from '../../hooks'
import { ApprovalPanel } from './ApprovalPanel'
import { formatDuffs } from './formatDuffs'

const sourceLabel: Record<PaymentSourceType, string> = {
  core: 'Core balance',
  platform: 'Platform balance',
  orchard: 'Shielded balance'
}

function describeFundingError (message: string | null, fromAddress: string | null): string | null {
  if (message == null || fromAddress == null) return null

  if (message === `Core address ${fromAddress} has no unspent outputs`) return 'This address has no spendable DASH.'
  if (message === 'Source address not found in this wallet') return 'The address this site chose does not belong to this wallet.'

  const amounts = /^Insufficient funds: (\d+) duffs available across \d+ unspent outputs?, need (\d+) duffs plus fee\b/.exec(message)
  if (amounts == null) return null

  return `This address has ${formatDuffs(amounts[1])} available. The payment needs ${formatDuffs(amounts[2])} plus the network fee.`
}

interface PaymentConfirmationProps {
  title: string
  id: string
  origin: string
  fromAddress: string | null
  sources: PaymentSourceType[]
  notice?: string | null
  children: React.ReactNode
  refresh: () => Promise<void>
  cancel: () => Promise<void>
  approve: (source: PaymentSourceType, feeDuffs: string, password: string) => Promise<void>
}

export function PaymentConfirmation ({ title, id, origin, fromAddress, sources, notice = null, children, refresh, cancel, approve }: PaymentConfirmationProps): React.JSX.Element {
  const api = useExtensionAPI()
  const [selected, select] = useState(sources[0])
  const [refreshingQuote, setRefreshingQuote] = useState(false)
  const source = sources.includes(selected) ? selected : sources[0]
  const [estimate, load] = useAsyncState<EstimatePaymentRequestResponse>(null, { initialLoading: true })
  const estimateFee = useCallback(async () => {
    await load(async () => await api.estimatePaymentRequest(id, source))
  }, [api, id, load, source])

  useEffect(() => { void estimateFee() }, [estimateFee])

  const quote = estimate.data?.source === source ? estimate.data : null
  const estimateNotice = describeFundingError(estimate.error, fromAddress) ?? estimate.error
  const previousFundingError = describeFundingError(notice, fromAddress)
  const paymentNotice = previousFundingError != null && quote != null
    ? 'The payment was not sent. Review it and confirm it again.'
    : previousFundingError ?? notice
  const showRefresh = refreshingQuote || estimate.error != null
  const refreshQuote = async (): Promise<void> => {
    setRefreshingQuote(true)
    try {
      await refresh()
      await estimateFee()
    } finally {
      setRefreshingQuote(false)
    }
  }

  return (
    <ApprovalPanel
      title={title}
      showLogo
      origin={origin}
      notice={estimateNotice ?? paymentNotice}
      approve={showRefresh
        ? undefined
        : async password => {
          if (quote == null) return
          await approve(source, quote.feeDuffs, password).catch(async (error: unknown) => {
            await estimateFee()
            if (error instanceof Error && describeFundingError(error.message, fromAddress) != null) return
            throw error
          })
        }}
      approveLabel='Send'
      approvingLabel='Sending…'
      approvalDisabled={quote == null || estimate.loading}
      cancel={cancel}
      refresh={showRefresh ? refreshQuote : undefined}
    >
      {children}
      {fromAddress == null && (sources.length === 1
        ? <SummaryRow compact label='Pay from' value={sourceLabel[source]} />
        : (
          <label className='flex items-center justify-between gap-3 text-sm'>
            Pay from
            <select
              value={source} className='max-w-full rounded-xl bg-dash-primary-dark-blue/5 p-2 dark:bg-white/5' onChange={event => {
                const next = sources.find(value => value === event.currentTarget.value)
                if (next != null) select(next)
              }}
            >
              {sources.map(value => <option key={value} value={value}>{sourceLabel[value]}</option>)}
            </select>
          </label>
          ))}
      {(estimate.loading || (quote == null && estimate.error == null)) &&
        <Text size='sm' dim role='status'>Estimating network fee…</Text>}
      {quote != null && (
        <div className='flex flex-col gap-1.5'>
          <SummaryRow compact label='Network fee' value={formatDuffs(quote.feeDuffs)} />
          <SummaryRow compact label='Total' value={formatDuffs(quote.totalDuffs)} />
        </div>
      )}
    </ApprovalPanel>
  )
}
