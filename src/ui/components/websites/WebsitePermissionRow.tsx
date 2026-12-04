import React from 'react'
import { Checkbox } from 'dash-ui-kit/react'

interface WebsitePermissionRowProps {
  checked: boolean
  onChange: () => void
  children: React.ReactNode
}

export function WebsitePermissionRow ({ checked, onChange, children }: WebsitePermissionRowProps): React.JSX.Element {
  return (
    <label className='flex cursor-pointer items-center justify-between gap-3 rounded-xl px-3 py-2 hover:bg-dash-primary-dark-blue/[0.03] focus-within:bg-dash-primary-dark-blue/[0.03]'>
      {children}
      <span className='flex size-4 shrink-0 items-center justify-center'>
        <Checkbox checked={checked} onChange={onChange} shape='circle' size='sm' className='shrink-0' />
      </span>
    </label>
  )
}
