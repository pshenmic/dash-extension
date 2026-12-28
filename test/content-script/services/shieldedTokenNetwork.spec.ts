import { ShieldedService } from '../../../src/content-script/services/ShieldedService'

// No network requests or financial actions: check the real cached SDK instance.
it('keeps a dedicated token SDK on its captured network when selection changes', () => {
  let selected = 'testnet'
  const base = { getNetwork: () => selected }
  const service = new ShieldedService({} as any, base as any)
  const isolated = service.forNetwork('testnet', true)
  expect(isolated).not.toBe(service)
  expect(isolated.sdk.getNetwork()).toBe('testnet')
  selected = 'mainnet'
  expect(service.sdk.getNetwork()).toBe('mainnet')
  expect(isolated.sdk.getNetwork()).toBe('testnet')
  expect(service.forNetwork('testnet', true).sdk).toBe(isolated.sdk)
})
