import React from 'react'
import { Button, Text } from 'dash-ui-kit/react'
import { AmountInputSection } from '../../../components/forms'
import { BalanceCard } from '../../../components/cards'
import { endpointLayer } from '../../../components/controls'
import { dashAmountToUsd, formatDashAmount, multiplyBigIntByPercentage } from '../../../../utils'
import type { SourceBalance } from '../hooks/useSourceBalance'
import type { TransferDraft } from '../types'

interface AmountStepProps {
  draft: TransferDraft
  balance: SourceBalance
  maxAmount: bigint | null
  amountError: string | null
  estimateError?: string | null
  isEstimating?: boolean
  onRetryEstimate?: () => void
  // A resumed operation sends its earlier amount, so typing is not capped.
  isPrepaid: boolean
  rate: number | null
  canContinue: boolean
  onAmountChange: (amount: string) => void
  onNext: () => void
}

// Step 2 of the send wizard: amount with slider, Max and the source balance.
export function AmountStep ({ draft, balance, maxAmount, amountError, estimateError, isEstimating, onRetryEstimate, isPrepaid, rate, canContinue, onAmountChange, onNext }: AmountStepProps): React.JSX.Element {
  const { decimals } = balance
  const isDash = draft.asset.type === 'dash'

  return (
    <div className='flex grow flex-col gap-6'>
      <AmountInputSection
        amount={draft.amount}
        onAmountChange={onAmountChange}
        onQuickAmount={(percentage) => {
          if (maxAmount != null) onAmountChange(formatDashAmount(multiplyBigIntByPercentage(maxAmount, percentage), decimals))
        }}
        selectedAsset={isDash ? 'credits' : 'token'}
        assetDecimals={decimals}
        maxBalance={maxAmount != null && maxAmount > 0n ? formatDashAmount(maxAmount, decimals) : null}
        rate={rate}
        max={isPrepaid ? null : maxAmount}
      />

      {amountError != null && (
        <Text size='sm' className='!text-red-500 -mt-4'>{amountError}</Text>
      )}

      <BalanceCard
        layer={endpointLayer(draft.from.type)}
        amount={balance.amount != null ? formatDashAmount(balance.amount, decimals) : ''}
        unit={balance.unit}
        usd={isDash ? dashAmountToUsd(balance.amount, decimals, rate) : undefined}
        loading={balance.amount == null}
      />

      {estimateError != null && (
        <div className='flex flex-col gap-2'>
          <Text size='sm' className='!text-red-500'>{estimateError}</Text>
          <Button colorScheme='lightBlue' onClick={onRetryEstimate}>Retry estimate</Button>
        </div>
      )}

      <Button colorScheme='brand' size='xl' className='mt-auto w-full shrink-0' disabled={!canContinue} onClick={onNext}>
        {isEstimating === true ? 'Estimating...' : 'Next'}
      </Button>
    </div>
  )
}
