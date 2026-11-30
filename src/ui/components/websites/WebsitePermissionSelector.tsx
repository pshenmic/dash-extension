import React, { useId, useState } from 'react'
import { Avatar, Checkbox, ChevronIcon, Identifier, Text } from 'dash-ui-kit/react'

interface WebsitePermissionSelectorProps {
  type: 'identities' | 'addresses'
  options: string[]
  selected: string[]
  onChange: (selected: string[]) => void
  disabled?: boolean
  showFullValues?: boolean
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

export function WebsitePermissionSelector ({ type, options, selected, onChange, disabled = false, showFullValues = false }: WebsitePermissionSelectorProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const checklistId = useId()
  const chosen = options.filter(value => selected.includes(value))
  const allSelected = chosen.length === options.length
  const label = LABELS[type]
  const summary = chosen.length === 0 ? `No ${label}` : `${chosen.length} of ${options.length} ${label}`

  const toggle = (value: string): void => {
    onChange(chosen.includes(value) ? chosen.filter(entry => entry !== value) : [...chosen, value])
  }

  return (
    <div className='flex flex-col items-start gap-2 min-w-0'>
      <button
        type='button'
        onClick={() => setOpen(!open)}
        disabled={disabled}
        aria-expanded={open}
        aria-controls={open ? checklistId : undefined}
        className='flex items-center gap-1.5 max-w-full px-2 py-1 rounded-full bg-white hover:bg-dash-brand/5 focus-visible:outline-2 focus-visible:outline-dash-brand cursor-pointer disabled:cursor-default disabled:opacity-60'
      >
        {type === 'identities' && chosen.length > 0 && (
          <span aria-hidden='true' className='flex -space-x-1.5 shrink-0'>
            {chosen.slice(0, 3).map(identifier => (
              <Avatar key={identifier} username={identifier} className='size-4 rounded-full ring-2 ring-white bg-white' />
            ))}
          </span>
        )}
        <Text size='sm' weight='medium' className='truncate !text-dash-brand'>{summary}</Text>
        <ChevronIcon className={`size-2.5 shrink-0 text-dash-brand transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <fieldset id={checklistId} aria-label={`Choose ${label}`} disabled={disabled} className='w-full min-w-0 p-1 max-h-[9.5rem] overflow-y-auto rounded-xl bg-white disabled:opacity-60'>
          {options.length > 1 && (
            <ChecklistRow checked={allSelected} onChange={() => onChange(allSelected ? [] : options)}>
              <Text size='sm' weight='medium'>All {label}</Text>
            </ChecklistRow>
          )}
          {options.map(value => (
            <ChecklistRow key={value} checked={chosen.includes(value)} onChange={() => toggle(value)}>
              <Identifier size='xs' avatar={type === 'identities'} highlight='both' middleEllipsis={!showFullValues} edgeChars={5} linesAdjustment={false} className='min-w-0'>
                {value}
              </Identifier>
            </ChecklistRow>
          ))}
        </fieldset>
      )}
    </div>
  )
}
