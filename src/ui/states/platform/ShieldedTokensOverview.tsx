import React from 'react'
import { Identifier, Text } from 'dash-ui-kit/react'
import { ShieldedTokenLookup } from '../../components/addresses'
import { SummaryRow } from '../../components/cards'
import { AssetBalanceLabel } from '../../components/data'
import { useShieldedTokenBalances } from '../../hooks'
import type { RepositoryScope } from '../../../types'
import { fromBaseUnit } from '../../../utils'

export function ShieldedTokensOverview ({ hide, scope }: { hide: boolean, scope: RepositoryScope }): React.JSX.Element {
  const { data, isLoading, load } = useShieldedTokenBalances(scope)

  return (
    <section className='flex flex-col gap-3' aria-label='Shielded tokens'>
      <Text size='lg' weight='medium' className='!text-dash-primary-dark-blue/48 !tracking-[-0.03em]'>
        Shielded tokens
      </Text>
      <ShieldedTokenLookup isLoading={isLoading} onLoad={async (password, tokenId) => await load(password, tokenId)} />
      {data?.length === 0 && <Text size='sm' dim>Find a shielded token by entering its token ID.</Text>}
      {data?.map(token => (
        <SummaryRow
          key={token.identifier}
          className='[&>div:first-child]:min-w-0 [&>div:first-child]:shrink'
          label={
            <div className='flex min-w-0 flex-col gap-1'>
              {token.localizations.en?.singularForm != null && (
                <Text size='sm' weight='medium' className='break-words'>{token.localizations.en.singularForm}</Text>
              )}
              <Identifier size='xs' highlight='both' middleEllipsis edgeChars={5}>{token.identifier}</Identifier>
            </div>
          }
          value={<AssetBalanceLabel balance={hide ? '••••••' : fromBaseUnit(token.balance, token.decimals)} unit='tokens' />}
        />
      ))}
    </section>
  )
}
