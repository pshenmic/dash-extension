const connectButton = document.querySelector('#connect')
const balanceButton = document.querySelector('#balance')
const addressButtons = [...document.querySelectorAll('[data-address-type]')]
const findUtxoButton = document.querySelector('#find-utxo')

const messageForm = document.querySelector('#message')
const transactionForm = document.querySelector('#transaction')
const builderForm = document.querySelector('#builder')
const paymentForm = document.querySelector('#payment')
const paymentSource = paymentForm.elements.fromAddress
const payButton = document.querySelector('#pay')
const hexField = transactionForm.elements.hex

const extensionStatus = document.querySelector('#extension-status')
const addressStatus = document.querySelector('#address-status')
const addressOptions = document.querySelector('#granted-addresses')
const log = document.querySelector('#log')
const entryTemplate = document.querySelector('#entry')

const extensionButtons = [
  connectButton,
  balanceButton,
  messageForm.querySelector('[type="submit"]'),
  transactionForm.querySelector('[type="submit"]'),
  payButton
]
const addressFields = {
  receive: [messageForm.elements.address, paymentForm.elements.address, builderForm.elements.recipient],
  send: [builderForm.elements.change]
}
const utxoFields = ['txid', 'vout', 'inputDuffs']
// Dash testnet addresses start with y (P2PKH), 8 or 9 (P2SH).
const testnetAddressPrefix = /^[y89]/

const state = {
  network: null,
  addresses: { receive: [], send: [] },
  foundUtxo: null,
  pending: new Set()
}

function updateAvailability () {
  const extension = window.dashPlatformExtension
  const available = extension != null
  const supportsAddressRequests = typeof extension?.signer?.requestAddress === 'function'
  const connecting = state.pending.has(connectButton)
  const requestingAddress = addressButtons.some(button => state.pending.has(button))
  const findingUtxo = state.pending.has(findUtxoButton)
  const paying = state.pending.has(payButton)
  const networkLabel = state.network == null ? '.' : ` · last reported network: ${state.network}`

  extensionStatus.textContent = available
    ? `Extension detected${networkLabel}`
    : 'Extension not detected. Load the dist folder as an unpacked extension in Chrome, then reload this page.'
  addressStatus.hidden = !available || supportsAddressRequests

  for (const button of extensionButtons) {
    button.disabled = !available || state.pending.has(button)
  }
  for (const button of addressButtons) {
    button.disabled = !supportsAddressRequests || requestingAddress || connecting || findingUtxo || paying
  }

  connectButton.disabled ||= requestingAddress || findingUtxo || paying
  payButton.disabled ||= requestingAddress || connecting
  paymentSource.disabled = paying
  findUtxoButton.disabled = state.addresses.send.length === 0 || findingUtxo || requestingAddress || connecting
}

function clearFoundUtxo () {
  if (state.foundUtxo == null) return

  for (const name of utxoFields) {
    const field = builderForm.elements[name]
    if (field.value === String(state.foundUtxo[name])) field.value = field.defaultValue
  }
  state.foundUtxo = null
}

function setAddresses (type, addresses) {
  const previousAddress = state.addresses[type][0]
  state.addresses[type] = addresses

  if (type === 'send') {
    clearFoundUtxo()
    const automaticSource = paymentSource.options[0]
    paymentSource.replaceChildren(automaticSource, ...addresses.map(address => new window.Option(address, address)))
    paymentSource.value = ''
  }

  const suggestions = new Set([...state.addresses.receive, ...state.addresses.send])
  addressOptions.replaceChildren(...Array.from(suggestions, address => new window.Option('', address)))

  for (const field of addressFields[type]) {
    if (field.value === '' || field.value === previousAddress) field.value = addresses[0] ?? ''
  }
}

function newMessage () {
  messageForm.elements.message.value = `Dash Extension test dApp · ${crypto.randomUUID()}`
}

function createLogEntry (title) {
  const row = entryTemplate.content.firstElementChild.cloneNode(true)
  row.querySelector('h3').textContent = title
  row.querySelector('pre').textContent = 'Waiting for a response...'
  log.prepend(row)
  return row
}

function showResult (row, result) {
  row.querySelector('pre').textContent = JSON.stringify(result, null, 2)
  if (typeof result?.signedHex !== 'string') return

  const copyButton = row.querySelector('[data-copy]')
  copyButton.hidden = false
  copyButton.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(result.signedHex)
      copyButton.textContent = 'HEX copied'
    } catch {
      copyButton.textContent = 'Select the HEX in the log'
    }
  })
}

async function runAction (title, trigger, action) {
  if (trigger.disabled) return

  const row = createLogEntry(title)
  state.pending.add(trigger)
  trigger.disabled = true
  updateAvailability()

  try {
    showResult(row, await action())
  } catch (error) {
    row.dataset.error = 'true'
    row.querySelector('pre').textContent = error instanceof Error ? error.message : String(error)
  } finally {
    state.pending.delete(trigger)
    trigger.disabled = false
    updateAvailability()
  }
}

function formValues (form) {
  return Object.fromEntries(new FormData(form))
}

function onClick (button, title, action) {
  button.addEventListener('click', () => runAction(title, button, action))
}

function onSubmit (form, title, action) {
  form.addEventListener('submit', event => {
    event.preventDefault()
    const trigger = event.submitter ?? form.querySelector('[type="submit"]')
    const values = formValues(form)
    return runAction(title, trigger, () => action(values))
  })
}

async function connectWallet () {
  const connection = await window.dashPlatformExtension.signer.connect()
  setAddresses('receive', [])
  setAddresses('send', [])
  state.network = null
  return connection
}

async function requestAddresses (type) {
  setAddresses(type, [])
  const addresses = await window.dashPlatformExtension.signer.requestAddress(type)
  setAddresses(type, addresses)
  return addresses
}

async function readCoreBalance (signer) {
  const balance = await signer.getCoreBalance()
  state.network = balance.network
  return balance
}

async function requestPayment ({ address, amountDuffs, fromAddress }) {
  const extension = window.dashPlatformExtension
  const { network } = await readCoreBalance(extension.signer)
  if (network !== 'testnet') {
    throw new Error('This test dApp supports payments only on testnet.')
  }

  const recipient = address.trim()
  if (!testnetAddressPrefix.test(recipient)) {
    throw new Error('Enter a testnet Core address for the recipient.')
  }

  const payment = { address: recipient, amountDuffs }
  if (fromAddress) payment.fromAddress = fromAddress
  return await extension.requestTransfer(payment)
}

async function postJson (path, values) {
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(values)
  })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error)
  return result
}

async function buildUnsignedTransaction (values) {
  const result = await postJson('/build-transaction', values)
  hexField.value = result.hex
  return result
}

async function findUtxo () {
  const { amountDuffs, feeDuffs } = formValues(builderForm)
  const addresses = state.addresses.send
  const utxo = await postJson('/find-utxo', { addresses, amountDuffs, feeDuffs })

  state.foundUtxo = utxo
  for (const name of utxoFields) builderForm.elements[name].value = utxo[name]
  return utxo
}

onClick(connectButton, 'signer.connect()', connectWallet)
onClick(balanceButton, 'signer.getCoreBalance()', () => readCoreBalance(window.dashPlatformExtension.signer))
for (const button of addressButtons) {
  const type = button.dataset.addressType
  onClick(button, `signer.requestAddress('${type}')`, () => requestAddresses(type))
}

onSubmit(messageForm, 'signer.signMessage()', ({ message, address }) =>
  window.dashPlatformExtension.signer.signMessage(message, address.trim()))
onSubmit(transactionForm, 'signer.signCoreTransaction()', ({ hex }) =>
  window.dashPlatformExtension.signer.signCoreTransaction(hex.trim()))
onSubmit(paymentForm, 'requestTransfer()', requestPayment)
onSubmit(builderForm, 'Build unsigned transaction', buildUnsignedTransaction)
onClick(findUtxoButton, 'Find testnet UTXO', findUtxo)

document.querySelector('#new-message').addEventListener('click', newMessage)
document.querySelector('#invalid-transaction').addEventListener('click', () => {
  hexField.value = '01000000000000000000'
  hexField.focus()
})
document.querySelector('#clear-log').addEventListener('click', () => log.replaceChildren())

newMessage()
updateAvailability()
window.addEventListener('load', updateAvailability, { once: true })
if (window.dashPlatformExtension == null) {
  const detection = setInterval(() => {
    if (window.dashPlatformExtension == null) return
    clearInterval(detection)
    updateAvailability()
  }, 250)
  setTimeout(() => clearInterval(detection), 6000)
}
