import React, { useState } from 'react'
import { LockIcon, Text, WebIcon } from 'dash-ui-kit/react'
import { getFaviconUrl } from '../../../utils'
import { useStaticAsset } from '../../hooks'

interface WebsiteRequestHeroProps {
  url?: string
  title: string
  description?: React.ReactNode
  compactOnShortViewport?: boolean
}

const parseUrl = (url: string): { host: string, secure: boolean } => {
  try {
    const parsed = new URL(url)
    return { host: parsed.host, secure: parsed.protocol === 'https:' }
  } catch {
    return { host: url, secure: false }
  }
}

export function WebsiteRequestHero ({ url, title, description, compactOnShortViewport = false }: WebsiteRequestHeroProps): React.JSX.Element {
  const [faviconFailed, setFaviconFailed] = useState(false)
  const site = url == null ? null : { ...parseUrl(url), url }
  const chainImage = useStaticAsset('asset-chain.png')

  return (
    <div className={`flex flex-col items-center gap-3 text-center ${compactOnShortViewport ? '[@media(max-height:520px)]:gap-2' : ''}`}>
      <div className={`relative w-[4.5rem] h-[5.375rem] ${compactOnShortViewport ? '[@media(max-height:520px)]:size-12 [@media(max-height:480px)]:hidden' : ''}`}>
        <img src={chainImage} alt='' className='absolute inset-0 size-full object-contain pointer-events-none select-none -rotate-25' />
      </div>

      <div className='flex flex-col items-center gap-2'>
        <Text as='h1' className='text-dash-primary-dark-blue !text-[1.75rem] !font-medium !leading-[1.2] tracking-[-0.03em]'>
          {title}
        </Text>
        {site != null && (
          <div className='inline-flex items-center gap-1.5 max-w-full px-3 py-1.5 rounded-full bg-dash-primary-dark-blue/5' title={site.url}>
            {faviconFailed
              ? <span aria-hidden='true' className='flex size-4 shrink-0'><WebIcon size={16} /></span>
              : <img src={getFaviconUrl(site.url, 32)} alt='' className='size-4 shrink-0 rounded-sm' onError={() => setFaviconFailed(true)} />}
            <Text size='sm' weight='medium' className='min-w-0 [overflow-wrap:anywhere]'>{site.host}</Text>
            {site.secure && <LockIcon size={12} className='shrink-0 text-dash-brand' />}
          </div>
        )}
      </div>

      {description != null && (
        <Text size='xs' weight='medium' dim className='max-w-[18rem]'>
          {description}
        </Text>
      )}
    </div>
  )
}
