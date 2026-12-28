import hash from 'hash.js'
import { PrivateKey } from 'eciesjs'
import { EventData } from '../../../../types/EventData'
import { APIHandler } from '../../APIHandler'
import { RemoveWalletPayload } from '../../../../types/messages/payloads/RemoveWalletPayload'
import { VoidResponse } from '../../../../types/messages/response/VoidResponse'
import { WalletRepository } from '../../../repository/WalletRepository'
import { ShieldedTokensRepository } from '../../../repository/ShieldedTokensRepository'
import { StorageAdapter } from '../../../storage/storageAdapter'
import { WalletType } from '../../../../types/WalletType'
import { Network } from '../../../../types/enums/Network'
import { validateWalletId } from '../../../../utils'

export class RemoveWalletHandler implements APIHandler {
  walletRepository: WalletRepository
  storageAdapter: StorageAdapter
  shieldedTokensRepository: ShieldedTokensRepository

  constructor (walletRepository: WalletRepository, storageAdapter: StorageAdapter, shieldedTokensRepository: ShieldedTokensRepository) {
    this.walletRepository = walletRepository
    this.storageAdapter = storageAdapter
    this.shieldedTokensRepository = shieldedTokensRepository
  }

  async handle (event: EventData): Promise<VoidResponse> {
    const payload: RemoveWalletPayload = event.payload

    const passwordPublicKey = await this.storageAdapter.get('passwordPublicKey')

    if (passwordPublicKey == null) {
      throw new Error('Password is not set')
    }

    const passwordHash = hash.sha256().update(payload.password).digest('hex')
    const secretKey = PrivateKey.fromHex(passwordHash)

    if (secretKey.publicKey.toHex() !== passwordPublicKey) {
      throw new Error('Invalid password')
    }

    const wallet = await this.walletRepository.getById(payload.walletId)

    if (wallet == null) {
      throw new Error(`Could not find wallet ${payload.walletId}`)
    }

    if (wallet.type === WalletType.seedphrase) {
      await this.shieldedTokensRepository.withWalletLock(payload.walletId, async () => {
        for (const network of Object.values(Network)) {
          await this.shieldedTokensRepository.forScope({ network, walletId: payload.walletId }).clear()
        }
        await this.removeWalletRecords(payload.walletId, wallet.type)
      })
    } else {
      await this.removeWalletRecords(payload.walletId, wallet.type)
    }

    const wallets = await this.storageAdapter.get('wallets') as string[]
    await this.storageAdapter.set('wallets', wallets.filter(id => id !== payload.walletId))

    const currentWalletId = await this.storageAdapter.get('currentWalletId') as string | null

    if (currentWalletId === payload.walletId) {
      await this.storageAdapter.set('currentWalletId', null)
    }

    return {}
  }

  private async removeWalletRecords (walletId: string, walletType: WalletType): Promise<void> {
    const networks = Object.values(Network)

    await Promise.all(networks.map(async (network) => {
      const storageKeys = [
        `wallet_${network}_${walletId}`,
        `identities_${network}_${walletId}`,
        `stateTransitions_${network}_${walletId}`,
        `appConnects_${network}_${walletId}`
      ]

      if (walletType === WalletType.keystore) {
        storageKeys.push(`keyPairs_${network}_${walletId}`)
      }

      await Promise.all(storageKeys.map(async (key) => await this.storageAdapter.remove(key)))
    }))
  }

  validatePayload (payload: RemoveWalletPayload): string | null {
    if (!validateWalletId(payload.walletId)) {
      return `Invalid wallet id: ${payload.walletId}`
    }

    if (typeof payload.password !== 'string' || payload.password.length === 0) {
      return 'Password must be included in the payload'
    }

    return null
  }
}
