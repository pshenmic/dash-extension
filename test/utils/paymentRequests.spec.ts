import {
  applyPaymentCancellation,
  isPaymentRequestExpired,
  toPaymentRequestView,
  validatePaymentAmount
} from '../../src/utils/paymentRequests'
import { PaymentRequest } from '../../src/types/PaymentRequest'
import { PaymentRequestStatus } from '../../src/types/enums/PaymentRequestStatus'
import { PAYMENT_REQUEST_TTL_MS } from '../../src/constants'

const request = (overrides: Partial<PaymentRequest> = {}): PaymentRequest => ({
  id: 'r1',
  origin: 'https://shop.example',
  network: 'testnet',
  walletId: 'abcdef',
  address: 'yVUKAMNURsDaGB4GFZgJUmYBoBJTW32stY',
  amountDuffs: '10000000',
  fromAddress: null,
  status: PaymentRequestStatus.pending,
  createdAt: 1_000,
  feeDuffs: null,
  transaction: null,
  result: null,
  error: null,
  ...overrides
})

describe('validatePaymentAmount', () => {
  it('takes a positive integer string of duffs', () => {
    expect(validatePaymentAmount('547')).toBeNull()
    expect(validatePaymentAmount('10000000')).toBeNull()
  })

  it.each([
    ['0'], ['-5'], ['007'], ['1.5'], [''], [' 1'], ['1e8']
  ])('refuses %p', (amount) => {
    expect(validatePaymentAmount(amount)).toBe('amountDuffs must be a positive integer string of duffs')
  })

  it('refuses anything that is not a string, a number included', () => {
    expect(validatePaymentAmount(10000)).not.toBeNull()
    expect(validatePaymentAmount(10000n)).not.toBeNull()
    expect(validatePaymentAmount(undefined)).not.toBeNull()
  })

  it('refuses more than can exist', () => {
    expect(validatePaymentAmount('2100000000000001')).toMatch('must not exceed')
  })

  it('refuses a payment no node would relay', () => {
    expect(validatePaymentAmount('546')).toMatch('greater than 546 duffs')
  })
})

describe('applyPaymentCancellation', () => {
  it('rejects a pending request the website cancelled', () => {
    const cancelled = applyPaymentCancellation(request(), { reason: 'closed', cancelledAt: 2_000 })

    expect(cancelled.status).toBe(PaymentRequestStatus.rejected)
    expect(cancelled.error).toMatch('window was closed')
  })

  it('leaves a request the user confirmed first as it is', () => {
    const confirmed = request({ status: PaymentRequestStatus.processing })

    expect(applyPaymentCancellation(confirmed, { reason: 'closed', cancelledAt: 2_000 })).toBe(confirmed)
  })
})

describe('isPaymentRequestExpired', () => {
  it('expires a request after its time to live', () => {
    expect(isPaymentRequestExpired(request(), 1_000 + PAYMENT_REQUEST_TTL_MS)).toBe(false)
    expect(isPaymentRequestExpired(request(), 1_001 + PAYMENT_REQUEST_TTL_MS)).toBe(true)
  })
})

describe('toPaymentRequestView', () => {
  it('tells the website nothing about the fee or the signed bytes', () => {
    const result = { id: 'r1', address: 'yVUKAMNURsDaGB4GFZgJUmYBoBJTW32stY', amountDuffs: '10000000', txid: 'b'.repeat(64) }
    const view = toPaymentRequestView(request({
      status: PaymentRequestStatus.completed,
      feeDuffs: '226',
      transaction: { txid: 'b'.repeat(64), hex: '0100' },
      result
    }))

    expect(view).toEqual({ id: 'r1', status: PaymentRequestStatus.completed, result, error: null })
  })
})
