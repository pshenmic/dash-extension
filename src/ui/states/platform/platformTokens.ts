import type { SelectableToken } from '../../components/controls'
import type { ShieldedTokenSnapshot } from '../../../types/ShieldedTokens'

export interface IdentityTokens {
  identityId: string
  tokens: SelectableToken[] | null
}

export interface PlatformToken {
  token: Omit<SelectableToken, 'balance'>
  holders: Map<string, bigint>
  // Missing for identity-only tokens, null for a saved ID awaiting its first check.
  shielded?: bigint | null
  checkedAt?: number
  total: bigint | null
}

// Each identity and the wallet's shielded pool contribute at most once per token.
export function collectPlatformTokens (identities: IdentityTokens[], shielded: ShieldedTokenSnapshot[], savedIds: string[] = []): { rows: PlatformToken[], incomplete: boolean } {
  const byId = new Map<string, PlatformToken>()
  let incomplete = false

  const add = (token: SelectableToken, identityId?: string, checkedAt?: number): void => {
    if (!/^\d+$/.test(token.balance) || !Number.isInteger(token.decimals) || token.decimals < 0 || token.decimals > 255) {
      incomplete = true
      return
    }
    const balance = BigInt(token.balance)
    if (balance === 0n && identityId != null) return
    const row: PlatformToken = byId.get(token.identifier) ?? { token, holders: new Map<string, bigint>(), total: 0n }
    if (row.token.decimals !== token.decimals) {
      incomplete = true
      return
    }
    if (identityId != null) {
      if (row.holders.has(identityId)) return
      row.holders.set(identityId, balance)
    } else {
      if (row.shielded != null) return
      row.shielded = balance
      row.checkedAt = checkedAt
    }
    row.total = (row.total ?? 0n) + balance
    byId.set(token.identifier, row)
  }

  for (const { identityId, tokens } of identities) {
    if (tokens == null) incomplete = true
    else tokens.forEach(token => add(token, identityId))
  }
  shielded.forEach(token => add(token, undefined, token.updatedAt))

  for (const identifier of savedIds) {
    const row = byId.get(identifier)
    if (row?.shielded != null) continue
    byId.set(identifier, {
      token: row?.token ?? { identifier, localizations: {}, decimals: 0 },
      holders: row?.holders ?? new Map(),
      shielded: null,
      total: null
    })
  }

  return { rows: [...byId.values()], incomplete }
}
