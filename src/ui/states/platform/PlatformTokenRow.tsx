import React from 'react'
import { AirplaneIcon, Avatar, Badge, ChevronIcon, Identifier, ShieldSmallIcon, Text, Tooltip } from 'dash-ui-kit/react'
import { AVATAR_LIMIT, ExplorerCopyChips, IconButton, IdentityAvatars, TextSkeleton, Username } from '../../components/common'
import { BigNumberDisplay } from '../../components/data'
import { fromBaseUnit, getTokenName } from '../../../utils'
import type { PlatformToken } from './platformTokens'

interface PlatformTokenRowProps {
  row: PlatformToken
  totalPending: boolean
  names: Map<string, string | null>
  hide: boolean
  expanded: boolean
  explorerUrl: string
  onSend: (identityId: string) => void
  onToggle: () => void
}

function Holder ({ id, name }: { id: string, name?: string | null }): React.JSX.Element {
  return (
    <div className='flex flex-col min-w-0 gap-0.5'>
      {name != null && name !== '' && <Username name={name} />}
      <Identifier avatar size='xs' highlight='both' middleEllipsis edgeChars={5} linesAdjustment={false}>{id}</Identifier>
    </div>
  )
}

export function PlatformTokenRow ({ row, totalPending, names, hide, expanded, explorerUrl, onSend, onToggle }: PlatformTokenRowProps): React.JSX.Element {
  const { token, total, holders, shielded } = row
  const name = getTokenName(token.localizations)
  const label = name === '' ? 'Token' : name
  const ids = [...holders.keys()]
  const amount = (value: bigint | null): React.ReactNode => {
    if (hide) return '••••••'
    if (value == null) return '-'
    const full = fromBaseUnit(value, token.decimals)
    return full.length > 14 ? <BigNumberDisplay>{full}</BigNumberDisplay> : full
  }
  const amountClass = 'min-w-0 text-right tabular-nums [overflow-wrap:anywhere]'
  const shield = (
    <Badge color='blue' variant='flat' size='xxs' className='!h-5 gap-1'>
      <ShieldSmallIcon size={12} color='currentColor' />
      Shielded
    </Badge>
  )

  return (
    <div className='rounded-[14px] bg-[rgba(12,28,51,0.04)] py-2 pl-2 pr-[15px]'>
      <div className='relative flex items-center gap-2'>
        <Avatar username={token.identifier} className='size-10 shrink-0 rounded-full' />
        <div className='flex flex-1 min-w-0 flex-col gap-1'>
          <button
            type='button'
            className='flex items-center w-full gap-2 text-left cursor-pointer before:absolute before:inset-0'
            aria-expanded={expanded}
            onClick={onToggle}
          >
            <div className='relative flex flex-1 min-w-0 flex-wrap items-center gap-x-2 gap-y-1'>
              <Text size='sm' weight='medium' className={`min-w-0 !leading-[1.2] ${expanded ? '[overflow-wrap:anywhere]' : 'truncate !whitespace-nowrap'}`}>
                {label}
              </Text>
              {ids.length > 0 && (
                <Tooltip content={(
                  <div className='flex flex-col gap-2 max-w-48'>
                    {ids.slice(0, AVATAR_LIMIT).map(id => <Holder key={id} id={id} name={names.get(id)} />)}
                    {ids.length > AVATAR_LIMIT && <Text size='xs' dim>Expand to see all {ids.length} identities.</Text>}
                  </div>
                )}
                >
                  <span aria-label={`${ids.length} ${ids.length === 1 ? 'identity' : 'identities'}`}>
                    <IdentityAvatars identifiers={ids} showOverflow />
                  </span>
                </Tooltip>
              )}
              {shielded !== undefined && shield}
            </div>
            <Text size='sm' weight='bold' className={`relative !font-extrabold !leading-[1.2] shrink-0 max-w-[45%] ${amountClass}`}>
              {totalPending ? <TextSkeleton className='w-12' /> : amount(total)}
            </Text>
            <ChevronIcon size={12} color='currentColor' className={`shrink-0 text-dash-primary-dark-blue/48 transition-transform ${expanded ? 'rotate-180' : ''}`} />
          </button>
          <div className='relative flex items-center gap-1'>
            <Identifier size='xs' weight='light' highlight='both' linesAdjustment={false} className='flex-1 min-w-0 !text-[0.625rem] !leading-[1.2] break-all select-text cursor-text'>
              {token.identifier}
            </Identifier>
            <ExplorerCopyChips value={token.identifier} explorerUrl={explorerUrl} copyLabel='Copy token ID' />
          </div>
        </div>
      </div>
      {expanded && (
        <div className='flex flex-col gap-2.5 mt-2 pt-2 pl-1 border-t border-dash-primary-dark-blue/10'>
          {[...holders].map(([id, balance]) => (
            <div key={id} className='flex items-center justify-between gap-2'>
              <Holder id={id} name={names.get(id)} />
              <div className='flex items-center gap-2 shrink-0 max-w-[55%]'>
                <Text size='xs' weight='medium' className={`!text-xs ${amountClass}`}>{amount(balance)}</Text>
                <IconButton variant='subtle' label={`Send ${label} from ${names.get(id) ?? id}`} onClick={() => onSend(id)}>
                  <AirplaneIcon size={14} color='currentColor' />
                </IconButton>
              </div>
            </div>
          ))}
          {shielded !== undefined && (
            <div className='flex items-center justify-between gap-2'>
              <div className='flex flex-col items-start gap-1'>
                {shield}
                <Text size='xs' dim>
                  {row.checkedAt == null ? 'Refresh to check this balance.' : `Checked ${new Date(row.checkedAt).toLocaleString()}`}
                </Text>
              </div>
              <Text size='xs' weight='medium' className={`mr-8 !text-xs !text-dash-brand ${amountClass}`}>{amount(shielded)}</Text>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
