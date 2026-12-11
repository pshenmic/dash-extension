import { PLATFORM_EXPLORER_URLS } from '../../../../constants'
import { PlatformExplorerClient } from '../../../../types/PlatformExplorerClient'
import { pollShieldedTokenFee } from './useIndexedShieldedTokenFee'

jest.mock('../../../hooks', () => ({ usePlatformExplorerClient: jest.fn() }))

describe('shielded token fees from Platform Explorer', () => {
  const hash = 'b'.repeat(64)
  const response = (status: number, data?: object): Response =>
    new Response(JSON.stringify(data), { status })

  beforeEach(() => {
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.restoreAllMocks()
    jest.useRealTimers()
  })

  it('waits for indexing and returns credits for the original hash and network', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response(404))
      .mockResolvedValueOnce(response(200, { status: 'SUCCESS', gasUsed: null }))
      .mockResolvedValueOnce(response(200, { status: 'SUCCESS', gasUsed: '119812840' }))

    const fee = pollShieldedTokenFee(new PlatformExplorerClient(), hash, 'testnet', new AbortController().signal)
    await jest.runAllTimersAsync()

    expect(await fee).toBe(119812840n)
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(
      Array(3).fill(`${PLATFORM_EXPLORER_URLS.testnet.api}/transaction/${hash}`)
    )
  })

  it('keeps the estimate if the explorer never returns a usable confirmed fee', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(response(200, { status: 'FAIL', gasUsed: 119812840 }))
      .mockResolvedValueOnce(response(200, { status: 'SUCCESS', gasUsed: '120.5' }))
      .mockResolvedValue(response(500))

    const fee = pollShieldedTokenFee(new PlatformExplorerClient(), hash, 'mainnet', new AbortController().signal)
    await jest.runAllTimersAsync()

    expect(await fee).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(5)
  })

  it('stops retrying when the result screen is closed', async () => {
    const fetch = jest.spyOn(globalThis, 'fetch').mockResolvedValue(response(404))
    const controller = new AbortController()
    const fee = pollShieldedTokenFee(new PlatformExplorerClient(), hash, 'testnet', controller.signal)
    controller.abort()
    await jest.runAllTimersAsync()

    expect(await fee).toBeNull()
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true)
  })
})
