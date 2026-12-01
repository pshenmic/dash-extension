import React, { useId, useState } from 'react'
import { Avatar, Checkbox, ChevronIcon, Identifier, Text } from 'dash-ui-kit/react'
import { WebsitePermissionButton } from './WebsitePermissionButton'

export interface WebsitePermission {
  type: 'identities' | 'addresses'
  options: string[]
  selected: string[]
  onChange: (selected: string[]) => void
}

const LABELS = {
  identities: 'identities',
  addresses: 'L1 addresses'
}

function ChecklistRow ({ checked, onChange, children }: { checked: boolean, onChange: () => void, children: React.ReactNode }): React.JSX.Element {
  return (
    <label className='flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-dash-primary-dark-blue/[0.03] cursor-pointer'>
      {children}
      <Checkbox checked={checked} onChange={onChange} shape='circle' size='sm' className='shrink-0' />
    </label>
  )
}

function PermissionChecklist ({ id, type, options, selected, onChange, disabled }: WebsitePermission & { id: string, disabled: boolean }): React.JSX.Element {
  const allSelected = selected.length === options.length
  const label = LABELS[type]

  const toggle = (value: string): void => {
    onChange(selected.includes(value) ? selected.filter(entry => entry !== value) : [...selected, value])
  }

  return (
    <fieldset id={id} aria-label={`Choose ${label}`} disabled={disabled} className='w-full min-w-0 p-1 max-h-[9.5rem] overflow-y-auto rounded-xl bg-white disabled:opacity-60'>
      {options.length > 1 && (
        <ChecklistRow checked={allSelected} onChange={() => onChange(allSelected ? [] : options)}>
          <Text size='sm' weight='medium'>All {label}</Text>
        </ChecklistRow>
      )}
      {options.map(value => (
        <ChecklistRow key={value} checked={selected.includes(value)} onChange={() => toggle(value)}>
          <Identifier size='xs' avatar={type === 'identities'} highlight='both' linesAdjustment={false} className='min-w-0'>
            {value}
          </Identifier>
        </ChecklistRow>
      ))}
    </fieldset>
  )
}

export function WebsitePermissionSelectors ({ permissions, disabled = false }: { permissions: WebsitePermission[], disabled?: boolean }): React.JSX.Element {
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
        {available.map(({ type, options, selected }) => {
          const open = openType === type
          const highlighted = open && available.length > 1
          const label = LABELS[type]
          const summary = selected.length === 0 ? `No ${label}` : `${selected.length} of ${options.length} ${label}`

          return (
            <WebsitePermissionButton
              key={type}
              variant={highlighted ? 'action' : 'selector'}
              onClick={() => setOpenType(open ? null : type)}
              disabled={disabled}
              aria-expanded={open}
              aria-controls={open ? checklistId : undefined}
            >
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
        })}
      </div>
      {openPermission != null && <PermissionChecklist key={openPermission.type} {...openPermission} id={checklistId} disabled={disabled} />}
    </div>
  )
}

export function WebsitePermissionSelector ({ disabled, ...permission }: WebsitePermission & { disabled?: boolean }): React.JSX.Element {
  return <WebsitePermissionSelectors permissions={[permission]} disabled={disabled} />
}
