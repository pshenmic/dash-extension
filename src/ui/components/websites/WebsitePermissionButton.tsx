import React from 'react'

interface WebsitePermissionButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'className' | 'type'> {
  variant?: 'selector' | 'action'
}

export function WebsitePermissionButton ({ variant = 'selector', ...props }: WebsitePermissionButtonProps): React.JSX.Element {
  const background = variant === 'action' ? 'bg-dash-brand/10 hover:bg-dash-brand/15' : 'bg-white hover:bg-dash-brand/5'

  return (
    <button
      {...props}
      type='button'
      className={`flex items-center gap-1.5 min-h-6 max-w-full px-2 py-1 rounded-full focus-visible:outline-2 focus-visible:outline-dash-brand cursor-pointer disabled:cursor-default disabled:opacity-60 ${background}`}
    />
  )
}
