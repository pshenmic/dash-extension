import React, { useCallback } from 'react'
import { useOutletContext } from 'react-router-dom'
import { withAccessControl } from '../../components/auth/withAccessControl'
import { LastTransaction, SeeAllTransactionsButton, TransactionsList } from '../../components/transactions'
import { useCoreBalance, useCoreTransactions, useDashRate, useHideBalance, useWalletCapabilities, type UseHideBalanceResult } from '../../hooks'
import type { OutletContext } from '../../types'
import { getCoreTransactionExplorerUrl } from '../../../utils'
import { ActionRow } from '../home/ActionRow'
import { CoreBalance } from './CoreBalance'
import { CoreStatistics } from './CoreStatistics'

const PREVIEW_LIMIT = 3

function CoreHomeState (): React.JSX.Element {
  const { currentNetwork, currentWallet } = useOutletContext<OutletContext>()
  const visibility = useHideBalance()

  return <CoreDashboard key={`${currentNetwork ?? ''}:${currentWallet ?? ''}`} {...visibility} />
}

/** Core layer home (Figma 10698:112). */
function CoreDashboard ({ hideBalance, toggleHide }: UseHideBalanceResult): React.JSX.Element {
  const { currentNetwork, currentWallet, walletsLoaded } = useOutletContext<OutletContext>()
  const { hasCoreLayer } = useWalletCapabilities()
  const readCore = walletsLoaded && currentWallet != null && hasCoreLayer
  const { balance, loading, error, reload } = useCoreBalance(currentWallet, readCore)
  const { transactions, loading: transactionsLoading, error: transactionsError, reload: reloadTransactions } =
    useCoreTransactions(PREVIEW_LIMIT, currentNetwork, currentWallet, readCore)
  const { rate, reload: reloadRate } = useDashRate(currentNetwork)

  const handleRefresh = useCallback((): void => {
    reload()
    reloadTransactions()
    reloadRate()
  }, [reload, reloadTransactions, reloadRate])

  const lastTransaction = transactions[0] ?? null

  return (
    <div className='flex flex-col gap-6'>
      <CoreBalance
        balance={balance}
        loading={loading}
        rate={rate}
        hide={hideBalance}
        onToggleHide={toggleHide}
        onRefresh={handleRefresh}
      />
      {readCore && error != null && <p role='status'>Core balance unavailable. Refresh to try again.</p>}
      <ActionRow scope='core' />
      <div className='flex flex-col gap-4'>
        <TransactionsList
          items={transactions}
          loading={transactionsLoading}
          error={transactionsError}
          rate={rate}
          hideAmounts={hideBalance}
          groupByDate={false}
          onItemClick={(item) => {
            if (item.hash == null || item.hash === '') return

            window.open(getCoreTransactionExplorerUrl(item.hash, currentNetwork ?? 'testnet'), '_blank')
          }}
          footer={(
            <SeeAllTransactionsButton scope='core' />
          )}
        />
        <CoreStatistics balance={balance} hide={hideBalance} loading={loading} />
        <LastTransaction
          loading={transactionsLoading}
          transaction={lastTransaction}
          explorerUrl={lastTransaction?.hash != null
            ? getCoreTransactionExplorerUrl(lastTransaction.hash, currentNetwork ?? 'testnet')
            : undefined}
          layer='Core'
          hide={hideBalance}
          rate={rate}
        />
      </div>
    </div>
  )
}

export default withAccessControl(CoreHomeState, { requireWallet: false })
