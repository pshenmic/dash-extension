import { DashPlatformSDK } from 'dash-platform-sdk'
import { DashCoreSDK } from 'dash-core-sdk'
import { base64 } from '@scure/base'
import hash from 'hash.js'
import { PrivateKey } from 'eciesjs'
import { PrivateAPIClient, WalletType } from '../../../src/types'
import { EventData } from '../../../src/types/EventData'
import { PrivateAPI } from '../../../src/content-script/api/PrivateAPI'
import { PublicAPI } from '../../../src/content-script/api/PublicAPI'
import { InspectStateTransitionHandler } from '../../../src/backend/inspectStateTransition'
import { MessagingMethods } from '../../../src/types/enums/MessagingMethods'
import { MemoryStorageAdapter } from '../../../src/content-script/storage/memoryStorageAdapter'
import { StorageAdapter } from '../../../src/content-script/storage/storageAdapter'
import { AppConnectsStorageSchema } from '../../../src/content-script/storage/storageSchema'
import { AppConnectStatus } from '../../../src/types/enums/AppConnectStatus'
import { AppConnectRepository } from '../../../src/content-script/repository/AppConnectRepository'
import runMigrations from '../../../src/content-script/storage/runMigrations'
import { connectBackend } from '../../helpers/connectBackend'
import { MAX_STATE_TRANSITION_SIZE_BASE64 } from '../../../src/constants'

// A website sees what the user granted it and nothing else. These go through
// PublicAPI.handleMessage, the same entry point a page's postMessage reaches,
// so the authorization that sits in front of the handlers is covered too.
describe('what a connected website may see', () => {
  const origin = 'https://app.example.com'
  const identityA = 'HT3pUBM1Uv2mKgdPEN1gxa7A4PdsvNY89aJbdSKQb5wR'
  const identityB = '2HPEBQW4JgatyogjFc5KdYzAXaPAyTEG4ShYYKS7w643'
  const addressA = 'yTbTaGZGMhyLkHNnLKhNLpBnCHnDwXqdQS'
  const addressB = 'yfZAr4GgoHfNvBNrGDRbDPjzCVQnGBzHRE'

  let sdk: DashPlatformSDK
  let privateAPIClient: PrivateAPIClient
  let publicAPI: PublicAPI
  let storage: StorageAdapter
  let walletId: string
  let connectId: string
  let readWalletBalance: jest.Mock

  const call = async (method: MessagingMethods, payload: object, from: string = origin): Promise<any> => {
    // Shaped like the message a page posts, which is all handleMessage reads.
    const data: EventData = {
      context: 'dash-extension',
      id: 'id',
      type: 'request',
      method,
      payload
    }

    // The production path: the content script serves every page method, asking
    // the backend only to decode a transition when one is involved.
    return await publicAPI.handleMessage(data, from)
  }

  const connect = async (from: string = origin): Promise<any> =>
    await call(MessagingMethods.CONNECT_APP, { url: from }, from)

  beforeEach(async () => {
    sdk = new DashPlatformSDK({ network: 'testnet' })
    storage = new MemoryStorageAdapter()

    await runMigrations(storage)

    const privateAPI = new PrivateAPI(sdk, new DashCoreSDK({ network: 'testnet' }), storage)
    privateAPIClient = new PrivateAPIClient()

    connectBackend(privateAPI)

    const passwordHash = hash.sha256().update('test').digest('hex')

    await storage.set('network', 'testnet')
    await storage.set('passwordPublicKey', PrivateKey.fromHex(passwordHash).publicKey.toHex())

    const wallet = await privateAPIClient.createWallet(WalletType.keystore)
    walletId = wallet.walletId

    await storage.set('currentWalletId', walletId)

    await storage.set(`identities_testnet_${walletId}`, {
      [identityA]: { index: 0, label: null, identifier: identityA, proTxHash: null, type: 'regular' },
      [identityB]: { index: 1, label: null, identifier: identityB, proTxHash: null, type: 'regular' }
    })

    // Handlers only: the page listener would answer the private client's
    // messages too, because the test bus is shared.
    const inspector = new InspectStateTransitionHandler()

    // The backend answers the balance in production; here it is a stub, so the
    // test covers who may ask rather than how the sum is computed.
    readWalletBalance = jest.fn(async () => ({ balance: '123456789' }))

    publicAPI = new PublicAPI(storage, async (encoded) => inspector.inspect(encoded), readWalletBalance)

    await connect()

    // The extension keys a connection by the hash of the origin; the test
    // bootstrap's chrome.runtime.getURL does not carry the id back.
    connectId = hash.sha256().update(origin).digest('hex').substring(0, 6)
  })

  describe('before the user approves', () => {
    it('tells the website nothing about the wallet', async () => {
      const response = await connect()

      expect(response.status).toBe(AppConnectStatus.pending)
      expect(response.identities).toEqual([])
      expect(response.currentIdentity).toBeNull()
      expect(response.addresses).toEqual([])
      expect(response.network).toBeNull()
    })

    it('refuses every other method', async () => {
      await expect(call(MessagingMethods.REQUEST_STATE_TRANSITION_APPROVAL, { base64: 'AA==' }))
        .rejects.toThrow(`Application on url ${origin} is not authorized`)
      await expect(call(MessagingMethods.REQUEST_ADDRESS, { type: 'receive' }))
        .rejects.toThrow(`Application on url ${origin} is not authorized`)
    })

    it('refuses a connection requested in the name of another website', async () => {
      await expect(call(MessagingMethods.CONNECT_APP, { url: 'https://evil.example.com' }))
        .rejects.toThrow(`Connection must be requested for the calling origin ${origin}`)
    })
  })

  describe('after the user approves', () => {
    it('shows only the granted identities', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      const response = await connect()

      expect(response.status).toBe(AppConnectStatus.approved)
      expect(response.identities.map((identity: any) => identity.identifier)).toEqual([identityA])
      expect(response.currentIdentity).toBe(identityA)
      expect(response.network).toBe('testnet')
    })

    it('may ask for an address, which is queued for the user rather than answered', async () => {
      await privateAPIClient.approveAppConnect(connectId)

      const response = await call(MessagingMethods.REQUEST_ADDRESS, { type: 'receive' })

      expect(response.request.origin).toBe(origin)
      expect(response.request.type).toBe('receive')
      expect(response.request.status).toBe('pending')
      // Nothing about the wallet travels with the queued request.
      expect(response.request.addresses).toBeNull()
      expect(response.redirectUrl).toContain(`#/request-address/${response.request.id as string}`)
    })

    it('finds its own request again when it asks a second time', async () => {
      await privateAPIClient.approveAppConnect(connectId)

      const first = await call(MessagingMethods.REQUEST_ADDRESS, { type: 'send' })
      const second = await call(MessagingMethods.REQUEST_ADDRESS, { type: 'send' })

      expect(second.request.id).toBe(first.request.id)
    })

    it('asks a different question for each kind of address', async () => {
      await privateAPIClient.approveAppConnect(connectId)

      const receive = await call(MessagingMethods.REQUEST_ADDRESS, { type: 'receive' })
      const send = await call(MessagingMethods.REQUEST_ADDRESS, { type: 'send' })

      expect(send.request.id).not.toBe(receive.request.id)
    })

    it('refuses a kind of address that does not exist', async () => {
      await privateAPIClient.approveAppConnect(connectId)

      await expect(call(MessagingMethods.REQUEST_ADDRESS, { type: 'change' }))
        .rejects.toThrow('type must be one of receive, send')
    })

    it('grants every identity of the wallet when the approval names none', async () => {
      await privateAPIClient.approveAppConnect(connectId)

      const response = await connect()

      expect(response.identities.map((identity: any) => identity.identifier)).toEqual([identityA, identityB])
    })

    it('does not name an identity the website may not see as its current one', async () => {
      await privateAPIClient.switchIdentity(identityB)
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      expect((await connect()).currentIdentity).toBe(identityA)
    })

    it('stops showing an identity the user takes away', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA, identityB])
      await privateAPIClient.setAppConnectIdentities(connectId, [identityB])

      expect((await connect()).identities.map((identity: any) => identity.identifier)).toEqual([identityB])
    })

    it('has no Core address to grant from a wallet without a Core xpub', async () => {
      await privateAPIClient.approveAppConnect(connectId)

      expect((await connect()).addresses).toEqual([])
    })

    it('shows the Core addresses the user granted', async () => {
      await privateAPIClient.approveAppConnect(connectId)
      await new AppConnectRepository(storage).setAddresses(connectId, [addressA, addressB])

      expect((await connect()).addresses).toEqual([addressA, addressB])
    })

    it('stops showing a Core address the user takes away', async () => {
      const appConnects = new AppConnectRepository(storage)

      await privateAPIClient.approveAppConnect(connectId)
      await appConnects.setAddresses(connectId, [addressA, addressB])
      await appConnects.setAddresses(connectId, [addressB])

      expect((await connect()).addresses).toEqual([addressB])
    })

    it('refuses a grant of an identity the wallet does not hold', async () => {
      await expect(privateAPIClient.approveAppConnect(connectId, ['Dxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx']))
        .rejects.toThrow('does not belong to this wallet')
    })
  })

  describe('signing a message', () => {
    const message = 'Sign in to app.example.com, nonce 4f2a'

    const ask = async (payload: object = { message, address: addressA }): Promise<any> =>
      await call(MessagingMethods.REQUEST_MESSAGE_SIGNATURE, payload)

    it('is refused before the user approves the connection', async () => {
      await expect(ask()).rejects.toThrow(`Application on url ${origin} is not authorized`)
    })

    it('queues a pending request and points at the screen that answers it', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      const { request, redirectUrl } = await ask()

      expect(request.status).toBe('pending')
      expect(request.message).toBe(message)
      expect(request.origin).toBe(origin)
      expect(request.address).toBe(addressA)
      expect(request.signature).toBeNull()
      expect(redirectUrl).toContain(request.id)
    })

    it('answers a repeat ask with the same request, which is how a page polls', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      const first = await ask()
      const second = await ask()

      expect(second.request.id).toBe(first.request.id)
    })

    it('makes the same message asked of another address a request of its own', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      const first = await ask()
      const second = await ask({ message, address: addressB })

      expect(second.request.id).not.toBe(first.request.id)
    })

    it('refuses an ask with no address to sign with', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      await expect(ask({ message })).rejects.toThrow('address must be a non-empty Core address')
    })

    it('tells the website it was turned down', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      const { request } = await ask()
      await privateAPIClient.rejectMessageSignature(request.id)

      expect((await ask()).request.status).toBe('rejected')
    })

    it('does not let a website answer its own request', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      const { request } = await ask()

      await expect(call(MessagingMethods.APPROVE_MESSAGE_SIGNATURE, { id: request.id, password: 'test' }))
        .rejects.toThrow('Could not find handler for method APPROVE_MESSAGE_SIGNATURE')
    })
  })

  describe('the wallet balance', () => {
    it('is refused before the user approves', async () => {
      await expect(call(MessagingMethods.GET_WALLET_BALANCE, {}))
        .rejects.toThrow(`Application on url ${origin} is not authorized`)

      expect(readWalletBalance).not.toHaveBeenCalled()
    })

    it('is served to a connected website, with the network', async () => {
      await privateAPIClient.approveAppConnect(connectId)

      expect(await call(MessagingMethods.GET_WALLET_BALANCE, {}))
        .toEqual({ balance: '123456789', network: 'testnet' })
    })

    it('carries nothing but the total', async () => {
      await privateAPIClient.approveAppConnect(connectId)

      expect(Object.keys(await call(MessagingMethods.GET_WALLET_BALANCE, {})).sort())
        .toEqual(['balance', 'network'])
    })
  })

  describe('the wallet API', () => {
    it('is not reachable from a page', async () => {
      await expect(call(MessagingMethods.GET_ALL_WALLETS, {}))
        .rejects.toThrow('Could not find handler for method GET_ALL_WALLETS')
    })

    it('does not let a website widen its own address grant', async () => {
      await privateAPIClient.approveAppConnect(connectId)

      await expect(call(MessagingMethods.SET_APP_CONNECT_ADDRESSES, { id: connectId, addresses: [addressA] }))
        .rejects.toThrow('Could not find handler for method SET_APP_CONNECT_ADDRESSES')
    })
  })

  describe('signing', () => {
    const transitionOf = (identityId: string): string => base64.encode(
      sdk.identities.createStateTransition('creditTransfer', {
        identityId,
        recipientId: identityId === identityA ? identityB : identityA,
        amount: 1000n,
        identityNonce: 1n
      }).bytes()
    )

    it('refuses a state transition owned by an identity the website was not granted', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      await expect(call(MessagingMethods.REQUEST_STATE_TRANSITION_APPROVAL, { base64: transitionOf(identityB) }))
        .rejects.toThrow(`State transition owner ${identityB} is not granted to this application`)

      expect(await storage.get(`stateTransitions_testnet_${walletId}`)).toBeNull()
    })

    it('accepts one owned by a granted identity', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      const response = await call(MessagingMethods.REQUEST_STATE_TRANSITION_APPROVAL, { base64: transitionOf(identityA) })

      expect(response.stateTransition.status).toBe('pending')
      expect(response.stateTransition.origin).toBe(origin)
      expect(response.redirectUrl).toContain(response.stateTransition.unsignedHash)
    })

    it('refuses a transition larger than the size bound before decoding it', async () => {
      await privateAPIClient.approveAppConnect(connectId, [identityA])

      await expect(call(MessagingMethods.REQUEST_STATE_TRANSITION_APPROVAL, {
        base64: 'A'.repeat(MAX_STATE_TRANSITION_SIZE_BASE64 + 1)
      })).rejects.toThrow('State transition is too large')
    })
  })
})

// Connections made before permissions existed carry no grant, and granting them
// everything is what the permission model exists to prevent.
describe('the permissions migration', () => {
  it('drops connections approved before permissions existed', async () => {
    const storage = new MemoryStorageAdapter()
    const appConnects: AppConnectsStorageSchema = {
      // @ts-expect-error written the way schema version 9 wrote it, without a grant
      abc123: { id: 'abc123', url: 'https://app.example.com', status: AppConnectStatus.approved }
    }

    await storage.set('schema_version', 9)
    await storage.set('wallets', ['wallet1'])
    await storage.set('wallet_testnet_wallet1', { walletId: 'wallet1', network: 'testnet', type: 'keystore', label: null, encryptedMnemonic: null, seedHash: null, currentIdentity: null })
    await storage.set('appConnects_testnet_wallet1', appConnects)

    await runMigrations(storage)

    expect(await storage.get('appConnects_testnet_wallet1')).toEqual({})
    expect(await storage.get('schema_version')).toBe(10)
  })
})
