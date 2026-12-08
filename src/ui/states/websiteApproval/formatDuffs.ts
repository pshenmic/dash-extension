import { CORE_DASH_DECIMALS, formatDashAmount } from '../../../utils'

export function formatDuffs (duffs: string): string {
  return `${formatDashAmount(BigInt(duffs), CORE_DASH_DECIMALS)} DASH`
}
