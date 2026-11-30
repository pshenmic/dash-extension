import { installWebLocks } from '../../helpers/webLocks'
import { QueueMessageSignatureHandler } from '../../../src/content-script/api/private/messageSignatures/queueMessageSignature'
import { MessageSignaturesRepository } from '../../../src/content-script/repository/MessageSignaturesRepository'
import hash from 'hash.js'
import { PublicAPI } from '../../../src/content-script/api/PublicAPI'
import { AppConnectRepository } from '../../../src/content-script/repository/AppConnectRepository'
import { MemoryStorageAdapter } from '../../../src/content-script/storage/memoryStorageAdapter'
import { MessagingMethods } from '../../../src/types/enums/MessagingMethods'

it('pins website authorization and queued request to the same wallet', async () => {
  const uninstall = installWebLocks()
  const storage = new MemoryStorageAdapter()
  const origin = 'https://scope.example'
  const id = hash.sha256().update(origin).digest('hex').substring(0, 6)
  await storage.set('network', 'testnet')
  await storage.set('currentWalletId', 'scopeA')
  await storage.set('appConnects_testnet_scopeA', { [id]: { id, url: origin, status: 'approved', identities: [] } })
  await storage.set('appConnects_testnet_scopeB', {})
  await storage.set('messageSignatures_testnet_scopeA', {})
  await storage.set('messageSignatures_testnet_scopeB', {})
  const lookup = AppConnectRepository.prototype.getByURL
  const spy = jest.spyOn(AppConnectRepository.prototype, 'getByURL').mockImplementation(async function (url) {
    const result = await lookup.call(this, url)
    await storage.set('currentWalletId', 'scopeB')
    return result
  })
  try {
    const api = new PublicAPI(storage, jest.fn(), jest.fn(), async (message, address, origin, scope) =>
      await new QueueMessageSignatureHandler(new MessageSignaturesRepository(storage), new AppConnectRepository(storage))
        .handle({ payload: { message, address, origin, scope } } as any))
    const event: any = { id: 'public', context: 'dash-extension', type: 'request', method: MessagingMethods.REQUEST_MESSAGE_SIGNATURE, payload: { message: 'challenge', address: 'yAddress' } }
    const { request } = await api.handleMessage(event, origin)
    const a: any = await storage.get('messageSignatures_testnet_scopeA')
    const b = await storage.get('messageSignatures_testnet_scopeB')
    expect(a[request.id].origin).toBe(origin)
    expect(b).toEqual({})
    await expect(api.handleMessage(event, origin)).rejects.toThrow('is not authorized')
  } finally { spy.mockRestore(); uninstall() }
})

it('keeps origins separate and reauthorizes inside the backend', async () => {
  const uninstall = installWebLocks()
  const storage = new MemoryStorageAdapter()
  const scope = { network: 'testnet' as const, walletId: 'origins' }
  await storage.set('network', scope.network)
  await storage.set('currentWalletId', scope.walletId)
  const origins = ['https://one.example', 'https://two.example']
  const connections = Object.fromEntries(origins.map(origin => {
    const id = hash.sha256().update(origin).digest('hex').substring(0, 6)
    return [id, { id, url: origin, status: 'approved', identities: [] }]
  }))
  await storage.set('appConnects_testnet_origins', connections)
  await storage.set('messageSignatures_testnet_origins', {})
  try {
    const handler = new QueueMessageSignatureHandler(new MessageSignaturesRepository(storage), new AppConnectRepository(storage))
    const ask = async (origin: string): Promise<any> => await handler.handle({ payload: { ...{ message: 'challenge', address: 'yAddress' }, origin, scope } } as any)
    const [a, b] = await Promise.all(origins.map(ask))
    expect(a.id).not.toBe(b.id)
    expect((await ask(origins[0])).id).toBe(a.id)
    await expect(ask('https://unapproved.example')).rejects.toThrow('is not authorized')
    expect(Object.keys(await storage.get('messageSignatures_testnet_origins') as object)).toHaveLength(2)
  } finally { uninstall() }
})
