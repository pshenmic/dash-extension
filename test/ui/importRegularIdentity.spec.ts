import React from 'react'
import { Outlet } from 'react-router-dom'
import { Button } from 'dash-ui-kit/react'
import Layout from '../../src/ui/components/layout/Layout'
import ImportRegularState from '../../src/ui/states/importIdentity/ImportRegularState'
import { Banner } from '../../src/ui/components/cards'
import { PrivateKeyInput } from '../../src/ui/components/keys'
import type { OutletContext } from '../../src/ui/types/OutletContext'

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useState: (initial: unknown) => mockRender.state(initial),
  useRef: (initial: unknown) => mockRender.slot({ current: initial }),
  useEffect: (effect: () => void, deps: unknown[]) => mockRender.effect(effect, deps),
  useLayoutEffect: (effect: () => void, deps: unknown[]) => mockRender.effect(effect, deps),
  useCallback: (callback: unknown, deps: unknown[]) => mockRender.memo(callback, deps)
}))
jest.mock('react-router-dom', () => ({
  Outlet: () => null,
  useNavigate: () => mockNavigate,
  useOutletContext: () => mockContext
}))
jest.mock('dash-ui-kit/react', () => ({
  Button: () => null,
  ThemeProvider: () => null
}))
jest.mock('../../src/ui/hooks', () => ({
  useExtensionAPI: () => mockAPI,
  useAutoLock: () => {},
  useSdk: () => ({})
}))
jest.mock('../../src/utils/sdkLoader', () => ({ setSdkNetwork: () => {} }))
jest.mock('../../src/ui/utils/extensionTab', () => ({
  isTabView: () => false,
  isPopupWindowView: async () => false
}))
jest.mock('../../src/ui/components/auth/withAccessControl', () => ({
  withAccessControl: (component: unknown) => component
}))
jest.mock('../../src/ui/components/cards', () => ({ Banner: () => null }))
jest.mock('../../src/ui/components/keys', () => ({ PrivateKeyInput: () => null }))
jest.mock('../../src/ui/components/Identities', () => ({ IdentityPreview: () => null }))
jest.mock('../../src/utils', () => ({
  processPrivateKey: async () => ({
    identity: { id: { base58: () => imported.identifier }, getPublicKeys: () => [] },
    key: { hex: () => 'synthetic-key' },
    balance: '0'
  })
}))

// No DOM dependency is needed to exercise the screen's event handlers and its
// real Layout outlet. Keep each component's hook state across explicit renders.
class Component {
  private cursor = 0
  private readonly slots: any[] = []
  private effects: Array<() => void> = []

  render (component: () => React.ReactNode): React.ReactNode {
    this.cursor = 0
    const tree = component()
    const effects = this.effects
    this.effects = []
    effects.forEach(effect => effect())
    return tree
  }

  slot<T> (initial: T): T {
    const index = this.cursor++
    if (!(index in this.slots)) this.slots[index] = initial
    return this.slots[index]
  }

  state (initial: any): [any, (next: any) => void] {
    const state = this.slot({ value: initial })
    return [state.value, next => {
      state.value = typeof next === 'function' ? next(state.value) : next
    }]
  }

  memo<T> (value: T, deps: unknown[]): T {
    const memo = this.slot<{ value: T, deps?: unknown[] }>({ value })
    if (memo.deps?.every((item, index) => Object.is(item, deps[index])) !== true) {
      memo.value = value
      memo.deps = deps
    }
    return memo.value
  }

  effect (effect: () => void, deps: unknown[]): void {
    const state = this.slot<{ deps?: unknown[], cleanup?: () => void }>({})
    if (state.deps?.every((item, index) => Object.is(item, deps[index])) === true) return
    this.effects.push(() => {
      state.cleanup?.()
      const cleanup = effect()
      if (typeof cleanup === 'function') state.cleanup = cleanup
      state.deps = deps
    })
  }
}

function propsOf (tree: React.ReactNode, type: unknown): any {
  for (const child of React.Children.toArray(tree)) {
    if (!React.isValidElement<{ children?: React.ReactNode }>(child)) continue
    if (child.type === type) return child.props
    const nested = propsOf(child.props.children, type)
    if (nested != null) return nested
  }
  return null
}

function deferred<T> (): { promise: Promise<T>, resolve: (value: T) => void } {
  let finish!: (value: T) => void
  const promise = new Promise<T>(resolve => { finish = resolve })
  return { promise, resolve: finish }
}

const tick = async (): Promise<void> => await new Promise(resolve => setImmediate(resolve))
const imported = { identifier: 'imported' }
const existing = { identifier: 'existing' }
const wallet = { walletId: 'origin', network: 'testnet', type: 'keystore' }
const otherWallet = { walletId: 'other', network: 'testnet', type: 'keystore' }
const mockNavigate = jest.fn()
const mockAPI = {
  getStatus: jest.fn(async () => ({ ready: true, network: 'testnet', currentWalletId: wallet.walletId, hasAnyWallet: true })),
  getAllWallets: jest.fn(async () => [wallet, otherWallet]),
  getIdentities: jest.fn(async () => [existing]),
  getCurrentIdentity: jest.fn(async (): Promise<string | null> => existing.identifier),
  importIdentity: jest.fn(async () => {}),
  switchIdentity: jest.fn(async () => {}),
  switchWallet: jest.fn(async () => {}),
  switchNetwork: jest.fn(async () => {})
}
let mockContext: OutletContext
let mockRender: Component

async function preview (): Promise<{
  renderLayout: () => OutletContext
  renderScreen: () => React.ReactNode
}> {
  const layout = new Component()
  const screen = new Component()
  const renderLayout = (): OutletContext => {
    mockRender = layout
    return propsOf(layout.render(Layout as () => React.ReactNode), Outlet).context
  }
  const renderScreen = (): React.ReactNode => {
    mockRender = screen
    return screen.render(() => ImportRegularState({}))
  }

  mockRender = layout
  void layout.render(Layout as () => React.ReactNode)
  await tick()
  mockContext = renderLayout()
  await tick()
  mockContext = renderLayout()
  const key = propsOf(renderScreen(), PrivateKeyInput)
  key.onValueChange(key.input.id, 'synthetic-key')
  void renderScreen()
  propsOf(renderScreen(), Button).onClick()
  void renderScreen()
  await tick()
  expect(propsOf(renderScreen(), Button).children).toBe('Import Identity')
  mockAPI.getIdentities.mockClear()
  return { renderLayout, renderScreen }
}

beforeEach(() => {
  jest.clearAllMocks()
})

test('waits for the wallet list and selection before navigating', async () => {
  const { renderLayout, renderScreen } = await preview()
  const list = deferred<Array<typeof imported>>()
  const selection = deferred<undefined>()
  mockAPI.getIdentities.mockReturnValueOnce(list.promise)
  mockAPI.switchIdentity.mockReturnValueOnce(selection.promise)

  const button = propsOf(renderScreen(), Button)
  button.onClick()
  await tick()

  expect(mockNavigate).not.toHaveBeenCalled()
  expect(mockAPI.importIdentity).toHaveBeenCalledTimes(1)
  expect(mockAPI.getIdentities).toHaveBeenCalledTimes(1)
  expect(mockAPI.switchIdentity).not.toHaveBeenCalled()

  list.resolve([existing, imported])
  await tick()
  expect(mockAPI.switchIdentity).toHaveBeenCalledTimes(1)
  expect(mockNavigate).not.toHaveBeenCalled()
  expect(propsOf(renderScreen(), Button).disabled).toBe(true)

  selection.resolve(undefined)
  await tick()
  expect(mockNavigate).toHaveBeenCalledWith('/home')
  expect(renderLayout().availableIdentities).toEqual([existing, imported])
  expect(renderLayout().currentIdentity).toBe(imported.identifier)
})

test('saves and selects the first identity once when confirmation is clicked twice', async () => {
  mockAPI.getIdentities.mockResolvedValueOnce([])
  mockAPI.getCurrentIdentity.mockResolvedValueOnce(null)
  const { renderLayout, renderScreen } = await preview()
  expect(renderLayout().availableIdentities).toEqual([])
  const save = deferred<undefined>()
  mockAPI.importIdentity.mockReturnValueOnce(save.promise)
  mockAPI.getIdentities.mockResolvedValueOnce([imported])

  const button = propsOf(renderScreen(), Button)
  button.onClick()
  button.onClick()
  await tick()
  const imports = mockAPI.importIdentity.mock.calls.length

  save.resolve(undefined)
  await tick()
  expect(imports).toBe(1)
  expect(renderLayout().availableIdentities).toEqual([imported])
  expect(renderLayout().currentIdentity).toBe(imported.identifier)
})

test('reports post-save failures and retries only the unfinished step', async () => {
  const { renderScreen } = await preview()
  mockAPI.getIdentities.mockRejectedValueOnce(new Error('list failed'))
  mockAPI.getIdentities.mockResolvedValueOnce([existing, imported])
  mockAPI.switchIdentity.mockRejectedValueOnce(new Error('selection failed'))

  propsOf(renderScreen(), Button).onClick()
  await tick()
  expect(propsOf(renderScreen(), Banner).message).toContain('Could not reload')
  expect(propsOf(renderScreen(), Button).children).toBe('Retry')
  expect(mockNavigate).not.toHaveBeenCalled()

  propsOf(renderScreen(), Button).onClick()
  await tick()
  expect(propsOf(renderScreen(), Banner).message).toContain('Could not select')
  expect(mockNavigate).not.toHaveBeenCalled()

  propsOf(renderScreen(), Button).onClick()
  await tick()
  expect(mockNavigate).toHaveBeenCalledWith('/home')
  expect(mockAPI.importIdentity).toHaveBeenCalledTimes(1)
  expect(mockAPI.getIdentities).toHaveBeenCalledTimes(2)
  expect(mockAPI.switchIdentity).toHaveBeenCalledTimes(2)
})

test('keeps the import form when saving fails', async () => {
  const { renderScreen } = await preview()
  mockAPI.importIdentity.mockRejectedValueOnce(new Error('could not save keys'))

  propsOf(renderScreen(), Button).onClick()
  await tick()
  expect(propsOf(renderScreen(), Button).children).toBe('Import Identity')
  expect(propsOf(renderScreen(), Banner).message).toContain('could not save keys')
  expect(mockAPI.getIdentities).not.toHaveBeenCalled()
  expect(mockAPI.switchIdentity).not.toHaveBeenCalled()
  expect(mockNavigate).not.toHaveBeenCalled()
})

test.each(['wallet', 'network'])('ignores a delayed selection after a %s change', async changed => {
  const { renderLayout, renderScreen } = await preview()
  const selection = deferred<undefined>()
  mockAPI.getIdentities.mockResolvedValueOnce([existing, imported])
  mockAPI.switchIdentity.mockReturnValueOnce(selection.promise)

  propsOf(renderScreen(), Button).onClick()
  await tick()
  expect(mockAPI.switchIdentity).toHaveBeenCalledTimes(1)

  if (changed === 'wallet') {
    await mockContext.setCurrentWallet(otherWallet.walletId)
  } else {
    mockAPI.getStatus.mockResolvedValueOnce({
      ready: true, network: 'mainnet', currentWalletId: otherWallet.walletId, hasAnyWallet: true
    })
    await mockContext.setCurrentNetwork('mainnet')
  }
  mockContext = renderLayout()
  await tick()

  selection.resolve(undefined)
  await tick()
  expect(mockNavigate).not.toHaveBeenCalled()
  expect(renderLayout().availableIdentities).not.toContain(imported)
  expect(renderLayout().currentIdentity).not.toBe(imported.identifier)
  expect(propsOf(renderScreen(), Banner).message).toContain('Return to the wallet and network')
})
