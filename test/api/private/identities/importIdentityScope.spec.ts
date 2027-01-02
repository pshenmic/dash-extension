import { PrivateKey } from 'eciesjs'
import { DashPlatformSDK } from 'dash-platform-sdk'
import { DashCoreSDK } from 'dash-core-sdk'
import { PrivateAPIClient, WalletType } from '../../../../src/types'
import { PrivateAPI } from '../../../../src/content-script/api/PrivateAPI'
import { MemoryStorageAdapter } from '../../../../src/content-script/storage/memoryStorageAdapter'
import { connectBackend } from '../../../helpers/connectBackend'
import runMigrations from '../../../../src/content-script/storage/runMigrations'

jest.mock('dash-platform-sdk/types', () => ({
  ...jest.requireActual('dash-platform-sdk/types'),
  PrivateKeyWASM: { fromHex: () => ({ getPublicKeyHash: () => 'test-hash' }) }
}))

test('an in-flight key import stays in its original wallet', async () => {
  let resumeImport = (): void => {}
  let startImport = (): void => {}
  const importStarted = new Promise<void>(resolve => { startImport = resolve })
  const importDelay = new Promise<void>(resolve => { resumeImport = resolve })
  const publicKeys = [{ getPublicKeyHash: () => 'test-hash', keyId: 0 }]
  const sdk = new DashPlatformSDK({ network: 'testnet' })
  jest.spyOn(sdk.identities, 'getIdentityPublicKeys')
    .mockImplementationOnce(async () => {
      startImport()
      await importDelay
      return publicKeys as any
    })
    .mockResolvedValue(publicKeys as any)

  const storage = new MemoryStorageAdapter()
  await runMigrations(storage)
  await storage.set('network', 'testnet')
  await storage.set('passwordPublicKey', new PrivateKey().publicKey.toHex())
  const api = new PrivateAPIClient()
  connectBackend(new PrivateAPI(sdk, new DashCoreSDK({ network: 'testnet' }), storage))

  const { walletId: originalWallet } = await api.createWallet(WalletType.keystore)
  const { walletId: otherWallet } = await api.createWallet(WalletType.keystore)
  await api.switchWallet(originalWallet)

  const identifier = 'J6toeWxpVqqgL8H21mAsLzcM6Sf8cPbzTqYoX7GsrzRj'
  const importing = api.importIdentity(identifier, ['01'.repeat(32)])
  await importStarted
  await api.switchWallet(otherWallet)
  resumeImport()
  await importing

  expect(await api.getIdentities()).toEqual([])
  expect(await api.getCurrentIdentity()).toBeNull()
  await api.switchWallet(originalWallet)
  expect((await api.getIdentities()).map(identity => identity.identifier)).toEqual([identifier])
  expect(await api.getAvailableKeyPairs(identifier)).toEqual([0])
  await api.switchIdentity(identifier)
  expect(await api.getCurrentIdentity()).toEqual(identifier)

  // Both wallets can hold the same identity, so membership alone cannot reject
  // a delayed selection for a wallet the user has left.
  await api.switchWallet(otherWallet)
  await api.importIdentity(identifier, ['01'.repeat(32)])
  await expect(api.switchIdentity(identifier, { network: 'testnet', walletId: originalWallet }))
    .rejects.toThrow('The selected wallet or network changed')
  expect(await api.getCurrentIdentity()).toBeNull()
})
