import React from 'react'
import { InfoCard } from '../../components/common'
import {
  RECEIVE_CORE_LAYER_NOTICE,
  RECEIVE_PLATFORM_LAYER_NOTICE,
  RECEIVE_SHIELDED_NOTICE
} from '../../constants/transferWarnings'
import type { ReceiveTarget } from './types'

interface ReceiveNoticeProps {
  target: ReceiveTarget
}

/** Receiving guidance for the selected address. */
export function ReceiveNotice ({ target }: ReceiveNoticeProps): React.JSX.Element {
  const notice = target.type === 'shielded'
    ? RECEIVE_SHIELDED_NOTICE
    : target.layer === 'Core' ? RECEIVE_CORE_LAYER_NOTICE : RECEIVE_PLATFORM_LAYER_NOTICE

  return (
    <InfoCard appearance='plain' backgroundColor='surface' title={notice.title}>
      {notice.text}
    </InfoCard>
  )
}
