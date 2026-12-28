import React from 'react'
import { Avatar, Badge } from 'dash-ui-kit/react'

export const AVATAR_LIMIT = 3

export function IdentityAvatars ({ identifiers, showOverflow = false }: { identifiers: string[], showOverflow?: boolean }): React.JSX.Element {
  const extra = identifiers.length - AVATAR_LIMIT
  const size = showOverflow ? 'size-5' : 'size-4'
  return (
    <span aria-hidden='true' className='flex -space-x-1.5 shrink-0'>
      {identifiers.slice(0, AVATAR_LIMIT).map(identifier => (
        <Avatar key={identifier} username={identifier} className={`${size} rounded-full ring-2 ring-white bg-white`} />
      ))}
      {showOverflow && extra > 0 && (
        <Badge color='gray' variant='flat' size='xxs' className='relative !h-5 min-w-5 !px-1 !bg-white !text-[11px] ring-1 ring-white'>
          +{extra}
        </Badge>
      )}
    </span>
  )
}
