import { EstimatePaymentRequestHandler } from '../../../../src/content-script/api/private/payments/estimatePaymentRequest'
import { GetPaymentRequestHandler } from '../../../../src/content-script/api/private/payments/getPaymentRequest'
import { PaymentRequestStatus } from '../../../../src/types/enums/PaymentRequestStatus'

// The request's scope supplies the xpub; neither the active repository's xpub
// nor a password participates in a fee estimate.
describe('ESTIMATE_PAYMENT_REQUEST', () => {
  let request: any
  let wallet: any
  let repository: any
  let scoped: any
  let walletRepository: any
  let coreSpend: any
  let handler: EstimatePaymentRequestHandler

  const estimate = async (source: string = 'core'): Promise<any> =>
    await handler.handle({ payload: { id: 'r1', source } } as any)

  beforeEach(() => {
    wallet = { walletId: 'wallet1', network: 'testnet', type: 'seedphrase' }
    request = {
      id: 'r1',
      walletId: 'wallet1',
      network: 'testnet',
      addressType: 'core',
      address: 'recipient',
      amountDuffs: '10000',
      fromAddress: null,
      status: PaymentRequestStatus.pending
    }
    repository = { getById: jest.fn(async () => request), getCancellation: jest.fn(async () => null) }
    scoped = { getCoreAccountXpub: jest.fn(async () => 'scopedXpub') }
    walletRepository = {
      getCurrent: jest.fn(async () => wallet),
      forScope: jest.fn(() => scoped),
      getCoreAccountXpub: jest.fn(() => { throw new Error('Unscoped xpub read') })
    }
    coreSpend = {
      plan: jest.fn(async () => ({ amountDuffs: 10000n, feeDuffs: 226n })),
      prepare: jest.fn(),
      broadcast: jest.fn(),
      rebroadcast: jest.fn()
    }
    handler = new EstimatePaymentRequestHandler(repository, walletRepository, coreSpend)
  })

  it('plans account zero in the request scope, without a password, signing or broadcasting', async () => {
    expect(await estimate()).toEqual({ source: 'core', amountDuffs: '10000', feeDuffs: '226', totalDuffs: '10226' })
    expect(walletRepository.forScope).toHaveBeenCalledWith({ network: 'testnet', walletId: 'wallet1' })
    expect(scoped.getCoreAccountXpub).toHaveBeenCalledWith(0)
    expect(coreSpend.plan).toHaveBeenCalledWith({
      wallet,
      xpub: 'scopedXpub',
      account: 0,
      outputs: [{ address: 'recipient', amountDuffs: 10000n }],
      fromAddress: undefined
    })
    expect(coreSpend.prepare).not.toHaveBeenCalled()
    expect(coreSpend.broadcast).not.toHaveBeenCalled()
    expect(coreSpend.rebroadcast).not.toHaveBeenCalled()
  })

  it('keeps bigint precision for the fee and total', async () => {
    request.amountDuffs = '9007199254740993'
    coreSpend.plan.mockResolvedValueOnce({ amountDuffs: 9007199254740993n, feeDuffs: 227n })
    expect(await estimate()).toMatchObject({ amountDuffs: '9007199254740993', feeDuffs: '227', totalDuffs: '9007199254741220' })
    expect(coreSpend.plan.mock.calls[0][0].outputs[0].amountDuffs).toBe(9007199254740993n)
  })

  it('uses the immutable fromAddress and propagates insufficient funds', async () => {
    request.fromAddress = 'sourceAddress'
    coreSpend.plan.mockRejectedValueOnce(new Error('Insufficient funds on sourceAddress'))
    await expect(estimate()).rejects.toThrow('Insufficient funds on sourceAddress')
    expect(coreSpend.plan.mock.calls[0][0].fromAddress).toBe('sourceAddress')
  })

  it.each(['platform', 'orchard'])('refuses unsupported source %s', async source => {
    await expect(estimate(source)).rejects.toThrow('is not supported yet')
    expect(coreSpend.plan).not.toHaveBeenCalled()
  })

  it.each(['platform', 'orchard'])('refuses unsupported recipient %s', async addressType => {
    request.addressType = addressType
    await expect(estimate()).rejects.toThrow('is not supported yet')
    expect(coreSpend.plan).not.toHaveBeenCalled()
  })

  it.each([{ walletId: 'other' }, { network: 'mainnet' }])('refuses a changed context %p', async changed => {
    wallet = { ...wallet, ...changed }
    await expect(estimate()).rejects.toThrow('wallet or network changed')
    expect(walletRepository.forScope).not.toHaveBeenCalled()
    expect(coreSpend.plan).not.toHaveBeenCalled()
  })

  it('requires a seedphrase wallet and a scoped xpub', async () => {
    wallet.type = 'keystore'
    await expect(estimate()).rejects.toThrow('only supported for a seedphrase wallet')
    wallet.type = 'seedphrase'
    scoped.getCoreAccountXpub.mockResolvedValueOnce(null)
    await expect(estimate()).rejects.toThrow('not initialized yet')
    expect(coreSpend.plan).not.toHaveBeenCalled()
  })

  it('refuses a missing or cancelled request', async () => {
    repository.getById.mockResolvedValueOnce(null)
    await expect(estimate()).rejects.toThrow('not found')
    repository.getCancellation.mockResolvedValueOnce({ reason: 'closed', cancelledAt: Date.now() })
    await expect(estimate()).rejects.toThrow('rejected and can no longer be priced')
    expect(coreSpend.plan).not.toHaveBeenCalled()
  })

  it.each(Object.values(PaymentRequestStatus).filter(status => status !== PaymentRequestStatus.pending))('refuses status %s', async status => {
    request.status = status
    await expect(estimate()).rejects.toThrow('can no longer be priced')
    expect(coreSpend.plan).not.toHaveBeenCalled()
  })

  it('validates the existing payload contract', () => {
    expect(handler.validatePayload({ id: 'r1', source: 'core' })).toBeNull()
    expect(handler.validatePayload({ id: '', source: 'core' })).toMatch('id must be')
    expect(handler.validatePayload({ id: 'r1', source: 'invalid' } as any)).toMatch('source must be')
  })

  it.each(['core', 'platform', 'orchard'])('GET_PAYMENT_REQUEST lists sources for %s without a registry', async addressType => {
    request.addressType = addressType
    const response = await new GetPaymentRequestHandler(repository, walletRepository).handle({ payload: { id: 'r1' } } as any)
    expect(response).toEqual({ request, sources: addressType === 'core' ? ['core'] : [], contextChanged: false })
  })
})
