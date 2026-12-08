import hash from 'hash.js'
import { PublicAPI } from '../../../src/content-script/api/PublicAPI'
import { CoreTransactionSignaturesRepository } from '../../../src/content-script/repository/CoreTransactionSignaturesRepository'
import { MessagingMethods } from '../../../src/types/enums/MessagingMethods'
import { CoreTransactionSignatureStatus } from '../../../src/types/enums/CoreTransactionSignatureStatus'
import { coreTransactionSignatureId } from '../../../src/utils/coreTransactionSignature'

const ORIGIN = 'https://swap.example.com'
const OTHER_ORIGIN = 'https://other.example.com'
const HEX = '0100000001aa00'

// What a website can do with signCoreTransaction: ask, and ask again to learn
// the answer. Signing itself is the approval screen's, through the private API.
describe('a website asks to sign a Core transaction', () => {
  let values: Record<string, any>
  let publicAPI: PublicAPI

  const connect = (origin: string, status = 'approved'): void => {
    const id = hash.sha256().update(origin).digest('hex').substring(0, 6)
    values.appConnects_testnet_wallet1 = { ...values.appConnects_testnet_wallet1, [id]: { id, url: origin, status, identities: [] } }
  }

  const call = async (method: MessagingMethods, payload: object, origin = ORIGIN): Promise<any> =>
    await publicAPI.handleMessage({ id: '1', context: 'dash-extension', type: 'request', method, payload } as any, origin)

  const ask = async (hex = HEX, origin = ORIGIN): Promise<any> => await call(MessagingMethods.SIGN_CORE_TRANSACTION, { hex }, origin)

  beforeEach(() => {
    values = {
      network: 'testnet',
      currentWalletId: 'wallet1',
      wallet_testnet_wallet1: { walletId: 'wallet1', network: 'testnet', type: 'seedphrase', label: null, encryptedMnemonic: null, seedHash: null, currentIdentity: null }
    }
    const storage = {
      getAll: async () => structuredClone(values),
      get: async (name: string) => structuredClone(values[name] ?? null),
      set: async (name: string, value: any) => { values[name] = structuredClone(value) },
      remove: async (name: string) => { Reflect.deleteProperty(values, name) }
    }

    publicAPI = new PublicAPI(
      storage,
      async () => { throw new Error('No transition is decoded in this test') },
      async () => { throw new Error('No balance is read in this test') }
    )
    connect(ORIGIN)
  })

  it('is refused before the connection is approved', async () => {
    connect(ORIGIN, 'pending')

    await expect(ask()).rejects.toThrow(`Application on url ${ORIGIN} is not authorized`)
  })

  it('queues the request under the current wallet and links the screen to it', async () => {
    const id = coreTransactionSignatureId(ORIGIN, HEX)
    const { request, redirectUrl } = await ask()

    expect(request).toEqual({ id, origin: ORIGIN, hex: HEX, status: 'pending', signedHex: null, txid: null, error: null })
    expect(redirectUrl).toMatch(new RegExp(`#/sign-transaction/${id}$`))
    expect(values[`coreTransactionSignature_testnet_wallet1_${id}`].origin).toBe(ORIGIN)
  })

  it('finds the same request when asked again, and reports the answer', async () => {
    const first = await ask()
    const second = await ask(HEX.toUpperCase())

    expect(second.request.id).toBe(first.request.id)

    await new CoreTransactionSignaturesRepository(publicAPI.storageAdapter).approve(first.request.id, '0200', 'b'.repeat(64))

    const answered = await ask()

    expect(answered.request.status).toBe('approved')
    expect(answered.request.signedHex).toBe('0200')
  })

  it('opens a new attempt after rejection and keeps each decision available to its own poll', async () => {
    const firstAttempt = { hex: HEX, attemptId: 'a'.repeat(32) }
    const nextAttempt = { hex: HEX, attemptId: 'b'.repeat(32) }
    const repository = new CoreTransactionSignaturesRepository(publicAPI.storageAdapter)
    const createOrRead = async (payload: object): Promise<any> => await call(MessagingMethods.SIGN_CORE_TRANSACTION, payload)

    const first = await createOrRead(firstAttempt)
    await repository.resolve(first.request.id, CoreTransactionSignatureStatus.rejected)

    await expect(createOrRead({ ...nextAttempt, poll: true })).rejects.toThrow('not found')
    const next = await createOrRead(nextAttempt)
    expect(next.request.id).not.toBe(first.request.id)
    expect(next.redirectUrl).toContain(next.request.id)
    expect(next.request.status).toBe('pending')

    await repository.approve(next.request.id, '0200', 'b'.repeat(64))
    expect((await createOrRead({ ...firstAttempt, poll: true })).request).toMatchObject({
      id: first.request.id, status: 'rejected', signedHex: null
    })
    expect((await createOrRead({ ...nextAttempt, poll: true })).request).toMatchObject({
      id: next.request.id, status: 'approved', signedHex: '0200'
    })
  })

  it('gives another website asking for the same bytes a request of its own', async () => {
    connect(OTHER_ORIGIN)

    const ours = await ask()
    const theirs = await ask(HEX, OTHER_ORIGIN)

    expect(theirs.request.id).not.toBe(ours.request.id)
    expect(theirs.request.origin).toBe(OTHER_ORIGIN)
  })

  it('refuses what is not transaction bytes', async () => {
    await expect(ask('0x01')).rejects.toThrow('hex must be an even number of hexadecimal characters')
  })

  it('cannot answer for the user', async () => {
    const { request } = await ask()

    for (const method of [MessagingMethods.APPROVE_CORE_TRANSACTION_SIGNATURE, MessagingMethods.REJECT_CORE_TRANSACTION_SIGNATURE]) {
      await expect(call(method, { id: request.id, password: 'test' })).rejects.toThrow(`Could not find handler for method ${method}`)
    }
  })
})
