import React, { useId, useState } from 'react'
import { Avatar, Checkbox, ChevronIcon, Identifier, Text, WalletIcon } from 'dash-ui-kit/react'
import { CORE_DASH_DECIMALS, formatDashAmount, PLATFORM_DASH_DECIMALS } from '../../../utils'
import { WebsitePermissionButton } from './WebsitePermissionButton'

export interface WebsitePermission {
  type: 'identities' | 'addresses'
  options: string[]
  selected: string[]
  onChange: (selected: string[]) => void
  balances?: ReadonlyMap<string, bigint>
  changeAddresses?: string[]
}

const LABELS = {
  identities: 'identities',
  addresses: 'L1 addresses'
}

function ChecklistRow ({ selection, children }: { selection?: { checked: boolean, onChange: () => void }, children: React.ReactNode }): React.JSX.Element {
  const rowClassName = 'flex items-center justify-between gap-3 px-3 py-2 rounded-xl'
  const content = (
    <>
      {children}
      <span className='flex size-4 shrink-0 items-center justify-center' aria-hidden={selection == null ? true : undefined}>
        {selection != null && <Checkbox {...selection} shape='circle' size='sm' className='shrink-0' />}
      </span>
    </>
  )

  return selection == null
    ? <div className={rowClassName}>{content}</div>
    : <label className={`${rowClassName} hover:bg-dash-primary-dark-blue/[0.03] cursor-pointer`}>{content}</label>
}

function PermissionChecklist ({ id, type, options, selected, onChange, balances, changeAddresses = [], disabled, groupSelection }: WebsitePermission & { id: string, disabled: boolean, groupSelection: boolean }): React.JSX.Element {
  const allSelected = selected.length === options.length
  const label = LABELS[type]
  const decimals = type === 'addresses' ? CORE_DASH_DECIMALS : PLATFORM_DASH_DECIMALS
  const rows = [
    ...options.map(value => ({ value, isChange: false })),
    ...changeAddresses.map(value => ({ value, isChange: true }))
  ]
  if (type === 'addresses' && balances != null) {
    rows.sort((left, right) => {
      const difference = (balances.get(right.value) ?? 0n) - (balances.get(left.value) ?? 0n)
      return difference === 0n ? 0 : difference > 0n ? 1 : -1
    })
  }

  const toggle = (value: string): void => {
    onChange(selected.includes(value) ? selected.filter(entry => entry !== value) : [...selected, value])
  }

  return (
    <fieldset id={id} aria-label={changeAddresses.length > 0 ? label : `Choose ${label}`} disabled={disabled} className='w-full min-w-0 p-1 max-h-[9.5rem] overflow-y-auto rounded-xl bg-white disabled:opacity-60'>
      {!groupSelection && options.length > 1 && (
        <ChecklistRow selection={{ checked: allSelected, onChange: () => onChange(allSelected ? [] : options) }}>
          <Text size='sm' weight='medium'>All {label}</Text>
        </ChecklistRow>
      )}
      {rows.map(({ value, isChange }) => {
        const balance = balances?.get(value)
        return (
          <ChecklistRow key={value} selection={isChange ? undefined : { checked: selected.includes(value), onChange: () => toggle(value) }}>
            <span className='flex min-w-0 flex-1 flex-col'>
              <Identifier size='xs' avatar={type === 'identities'} highlight='both' linesAdjustment={false} className='min-w-0'>
                {value}
              </Identifier>
              {isChange && <Text size='xs' dim>Wallet change · not shared</Text>}
            </span>
            {balance != null && (
              <Text size='xs' weight='medium' dim={balance === 0n} className='shrink-0 text-right tabular-nums whitespace-nowrap'>
                {formatDashAmount(balance, decimals)} DASH
              </Text>
            )}
          </ChecklistRow>
        )
      })}
    </fieldset>
  )
}

export function WebsitePermissionSelectors ({ permissions, disabled = false, groupSelection = false }: { permissions: WebsitePermission[], disabled?: boolean, groupSelection?: boolean }): React.JSX.Element {
  const [openType, setOpenType] = useState<WebsitePermission['type'] | null>(null)
  const checklistId = useId()
  const available = permissions.map(permission => ({
    ...permission,
    selected: permission.options.filter(value => permission.selected.includes(value))
  }))
  const openPermission = available.find(permission => permission.type === openType)

  return (
    <div className='flex min-w-0 flex-col gap-2'>
      <div className='flex flex-wrap items-center gap-2'>
        {available.map(({ type, options, selected, onChange, changeAddresses }) => {
          const open = openType === type
          const highlighted = open && available.length > 1
          const label = LABELS[type]
          const hasChangeAddresses = (changeAddresses?.length ?? 0) > 0
          const summary = hasChangeAddresses
            ? (options.length > 0 ? `${selected.length} of ${options.length} receiving addresses` : 'View L1 addresses')
            : (selected.length === 0 ? `No ${label}` : `${selected.length} of ${options.length} ${label}`)
          const checked = options.length > 0 && selected.length === options.length
          const mixed = selected.length > 0 && !checked

          const trigger = (
            <WebsitePermissionButton
              key={type}
              variant={highlighted ? 'action' : 'selector'}
              onClick={() => setOpenType(open ? null : type)}
              disabled={disabled}
              aria-expanded={open}
              aria-controls={open ? checklistId : undefined}
            >
              {type === 'addresses' && (
                <span aria-hidden='true' className='flex shrink-0 text-dash-brand'>
                  <WalletIcon size={16} color='currentColor' />
                </span>
              )}
              {type === 'identities' && selected.length > 0 && (
                <span aria-hidden='true' className='flex -space-x-1.5 shrink-0'>
                  {selected.slice(0, 3).map(identifier => (
                    <Avatar key={identifier} username={identifier} className='size-4 rounded-full ring-2 ring-white bg-white' />
                  ))}
                </span>
              )}
              <Text size='sm' weight='medium' className={`truncate ${highlighted ? '!text-brand-dark' : '!text-dash-brand'}`}>{summary}</Text>
              <ChevronIcon className={`size-2.5 shrink-0 text-dash-brand transition-transform ${open ? 'rotate-180' : ''}`} />
            </WebsitePermissionButton>
          )

          return groupSelection && options.length > 0
            ? (
              <div key={type} className='flex min-w-0 max-w-full items-center gap-1'>
                <label className='grid size-6 shrink-0 place-items-center'>
                  <input
                    type='checkbox'
                    ref={input => { if (input != null) input.indeterminate = mixed }}
                    aria-label={hasChangeAddresses ? 'Select all receiving addresses' : `Select all ${label}`}
                    checked={checked}
                    disabled={disabled}
                    onChange={() => onChange(checked ? [] : options)}
                    className='size-4 cursor-pointer accent-dash-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-dash-brand disabled:cursor-default'
                  />
                </label>
                {trigger}
              </div>
              )
            : trigger
        })}
      </div>
      {openPermission != null && <PermissionChecklist key={openPermission.type} {...openPermission} id={checklistId} disabled={disabled} groupSelection={groupSelection} />}
    </div>
  )
}

export function WebsitePermissionSelector ({ disabled, ...permission }: WebsitePermission & { disabled?: boolean }): React.JSX.Element {
  return <WebsitePermissionSelectors permissions={[permission]} disabled={disabled} groupSelection />
}
