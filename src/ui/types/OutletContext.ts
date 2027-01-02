import React from 'react'
import { RepositoryScope } from '../../types/RepositoryScope'
import { WalletAccountInfo } from '../../types/messages/response/GetAllWalletsResponse'
import { Identity, NetworkType, WalletType } from '../../types'

export interface HeaderConfigOverride {
  showBackButton?: boolean
  hideLeftSection?: boolean
  imageType?: 'coins' | 'app' | 'userChain' | 'warning' | 'coin'
  imageClasses?: string
  containerClasses?: string
}

export interface SavedIdentityImport {
  identifier: string
  scope: RepositoryScope
  identities?: Identity[]
}

export interface OutletContext {
  currentNetwork: NetworkType | null
  setCurrentNetwork: (network: NetworkType | null) => void
  currentWallet: string | null
  setCurrentWallet: (wallet: string | null) => void
  currentIdentity: string | null
  setCurrentIdentity: (identity: string | null) => void
  allWallets: WalletAccountInfo[]
  hasAnyWallet: boolean
  /** False until the first wallet list arrives. */
  walletsLoaded: boolean
  /** False until the current wallet's identities arrive. */
  identitiesLoaded: boolean
  finishIdentityImport: (saved: SavedIdentityImport, onListLoaded: (identities: Identity[]) => void) => Promise<void>
  availableIdentities: Identity[]
  /** Refetches the current wallet's identities. Pass walletId right after switching to it. */
  reloadIdentities: (walletId?: string | null) => Promise<void>
  createWallet: (walletType: WalletType, mnemonic?: string) => Promise<{ walletId: string }>
  headerComponent: React.ReactNode
  setHeaderComponent: (component: React.ReactNode) => void
  headerConfigOverride: HeaderConfigOverride | null
  setHeaderConfigOverride: (config: HeaderConfigOverride | null) => void
}
