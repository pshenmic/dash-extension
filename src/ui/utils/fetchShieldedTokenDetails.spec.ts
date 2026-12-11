import type { DashPlatformSDK } from 'dash-platform-sdk'
import { fetchShieldedTokenDetails } from './fetchShieldedTokenDetails'

describe('shielded token metadata', () => {
  it('stops before resolving the data contract if the popup switches networks', async () => {
    const getNetwork = jest.fn().mockReturnValue('testnet')
    const getDataContractByIdentifier = jest.fn()
    const getTokenContractInfo = jest.fn(async () => {
      getNetwork.mockReturnValue('mainnet')
      return { dataContractId: 'contract', tokenContractPosition: 0 }
    })
    const sdk = {
      getNetwork,
      tokens: { getTokenContractInfo },
      dataContracts: { getDataContractByIdentifier }
    } as unknown as DashPlatformSDK

    await expect(fetchShieldedTokenDetails(sdk, 'token', 'testnet')).rejects.toThrow('network switch')

    expect(getTokenContractInfo).toHaveBeenCalledWith('token')
    expect(getDataContractByIdentifier).not.toHaveBeenCalled()
  })
})
