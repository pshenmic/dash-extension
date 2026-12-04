# Integrating Dash Extension into your dApp

Dash Extension holds the user's keys. After the user connects, your dApp can use Core (L1) addresses and Platform (L2) identities that the user has shared. The extension asks for approval on new signing and payment requests. Your code never sees a private key or the password.

- [How it works](#how-it-works)
- [Quickstart](#quickstart)
- [Step by step](#step-by-step)
- [Dash Core (L1)](#dash-core-l1)
- [Choosing a network](#choosing-a-network)
- [Handling errors](#handling-errors)
- [Page requirements](#page-requirements)
- [Recipes](#recipes)
- [TypeScript](#typescript)
- [Test your integration](#test-your-integration)
- [Using your own SDK](#using-your-own-sdk)

## How it works

This sequence shows a Dash Platform state transition. For Core balances, signatures and payments, see [Dash Core (L1)](#dash-core-l1).

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant App as Your dApp
    participant Ext as Dash Extension
    participant Net as Dash Platform

    App->>Ext: signer.connect()
    Ext->>User: Website Connection Request
    User-->>Ext: Allow
    Ext-->>App: identities, currentIdentity and addresses
    App->>App: Build the state transition with your own SDK
    App->>Ext: signer.signAndBroadcast(transition.hex())
    Ext->>User: Transaction Approval
    User-->>Ext: Choose a key, enter password, Sign
    Ext->>Net: Broadcast and wait for the result
    Net-->>Ext: Confirmed
    Ext-->>App: the signed transition and its hash
```

The extension provides one browser global. Platform integrations also install their own SDK.

| What | Available | What it is |
|---|---|---|
| `window.dashPlatformExtension` | Shortly after load on [supported pages](#page-requirements) | The `signer` for connections, balances and signatures, plus `requestSendPayment()` |
| `dash-platform-sdk` (npm) | Once you install it | Builds and queries transitions. See [Using your own SDK](#using-your-own-sdk) |

> [!IMPORTANT]
> The extension no longer injects `window.dashPlatformSDK`. It used to, on approved sites, but its WebAssembly needs `crossOriginIsolated`, which a third-party page cannot have — so the injection threw a `SharedArrayBuffer` error and downloaded ~4 MB on every approved page. Install the SDK from npm instead.

## Quickstart

A complete example that publishes a `note` document on testnet. Call `publishNote` from a click handler so that the browser allows the popups.

```bash
npm install dash-platform-sdk
```

```js
import { DashPlatformSDK } from 'dash-platform-sdk'

// Set this to the network your dApp and its data contract live on
const NETWORK = 'testnet'
const DATA_CONTRACT_ID = '9jf2T5mLuoEXN2r24w9Kd5MNtJUnoMoB7YtFQNRznem3'

// The signer doesn't exist at the moment your script starts, so wait for it
async function waitFor (getValue, timeoutMs) {
  const deadline = Date.now() + timeoutMs

  while (getValue() == null) {
    if (Date.now() > deadline) return null
    await new Promise(resolve => setTimeout(resolve, 50))
  }

  return getValue()
}

async function connectWallet () {
  const extension = await waitFor(() => window.dashPlatformExtension, 5000)

  if (extension == null) {
    throw new Error('Dash Extension is not installed or is blocked on this page')
  }

  const { currentIdentity, identities } = await extension.signer.connect()

  if (currentIdentity == null) {
    throw new Error('This wallet has no identities yet')
  }

  const sdk = new DashPlatformSDK({ network: NETWORK })

  return { signer: extension.signer, sdk, currentIdentity, identities }
}

async function publishNote (message) {
  const { signer, sdk, currentIdentity } = await connectWallet()

  const nonce = await sdk.identities.getIdentityContractNonce(currentIdentity, DATA_CONTRACT_ID)
  const identityContractNonce = nonce + 1n

  const document = sdk.documents.create(DATA_CONTRACT_ID, 'note', { message }, currentIdentity, identityContractNonce)
  const transition = sdk.documents.createStateTransition(document, 'create', { identityContractNonce })

  // Pass hex, not the object. See "Sign and broadcast" below.
  // Resolves once the network has confirmed the transaction.
  const signed = await signer.signAndBroadcast(transition.hex())

  // The hash of what the extension actually signed, which is not necessarily
  // the transition you built. See "Sign and broadcast" below.
  return signed.signedHash
}
```

## Step by step

### 1. Detect the extension

`window.dashPlatformExtension` appears a moment after the page starts, because the extension injects it asynchronously. Checking once at startup gives a false "not installed", so poll for a few seconds as `waitFor` does above.

If it never appears, either the extension isn't installed or the page doesn't meet the [page requirements](#page-requirements).

### 2. Connect

```js
const { currentIdentity, identities, addresses } = await window.dashPlatformExtension.signer.connect()
```

- **First call for a site:** opens the Connection Request popup and waits for the user. It rejects if the user clicks Reject or closes the popup.
- **Already approved:** resolves straight away with no popup, so it's safe to call on every page load if you want to restore a session. For a site the user hasn't approved yet, that same call opens a popup, so keep the first call behind a button.
- **Scope of an approval:** it covers one origin on one network in one wallet. If the user switches wallet or network, your site asks again.

The result looks like this:

```js
const connection = {
  currentIdentity: 'Aa1ZUSjKsQDNJTV53NYs7PtaxKjCxdegZrqeywFy5y4M', // null if no identity is granted
  identities: [
    { identifier: 'Aa1ZUSjKsQDNJTV53NYs7PtaxKjCxdegZrqeywFy5y4M', type: 'regular', proTxHash: null }
  ],
  addresses: []
}
```

`identities` contains the objects the user shared, with type `regular`, `masternode` or `voting`. `currentIdentity` is the wallet's current identity if shared, or the first shared identity. `addresses` contains any saved grants for Core receiving addresses.

Users can connect without sharing a Platform identity. The Connection Request screen lets users choose identities, and Core addresses are requested in [a separate approval](#request-a-core-address). The user can manage saved grants in Connected Websites. Disconnecting the site removes the approval and the next connection opens the approval popup again.

Address grants control which receiving addresses `connect()` exposes. Clearing those grants leaves the origin approved. Balance reads still cover the whole Core account, and signing and payment requests still have their own confirmation and wallet checks.

### 3. Build a state transition

Fetch the current nonce, add one, and build the transition with your own SDK. The method depends on what you're doing. See [Recipes](#recipes) and the [SDK documentation](https://pshenmic.github.io/dash-platform-sdk/index.html).

### 4. Sign and broadcast

```js
const { signedHash } = await window.dashPlatformExtension.signer.signAndBroadcast(transition.hex())

console.log('Transaction hash:', signedHash)
```

> [!IMPORTANT]
> Pass a serialized transition, not a `StateTransitionWASM`. The signer takes a hex or base64 string: `transition.hex()` or `transition.base64()`.

The extension opens the Transaction Approval popup, where the user reviews the decoded transaction, chooses a signing key and enters their password. The promise settles as follows:

- **Resolves** after the transition has been broadcast and the network has returned its result. You don't need to call `waitForStateTransitionResult` yourself.
- **Rejects** if the user cancels, if broadcasting fails, or after 3 minutes without a decision.

The result describes the transition that actually went out:

| Field | What it is |
|---|---|
| `signedHash` | Hash of the signed transition: its id on the network |
| `signedBase64` | The signed transition, base64. Decode it with `StateTransitionWASM.fromBase64()` if you need to inspect it |

> [!WARNING]
> Use `signedHash` rather than computing the hash yourself. The extension has already broadcast the transition under that hash, and you don't have to keep the object you built or apply the signature to it.

The site may only submit transitions owned by an identity it was granted. Sites can't submit identity creation transitions.

## Dash Core (L1)

Call `signer.connect()` before using these methods. Core balance reads, signatures and payments require a seed phrase wallet with an initialized Core xpub. Start actions that open an approval popup from a user click. For a Core-only integration, these calls work without installing `dash-platform-sdk`.

**Amounts use duffs.** One DASH is 100,000,000 duffs. The extension exchanges amounts as integer strings. Use `BigInt` locally for arithmetic and convert back with `.toString()` before sending an amount. Keep `Number` out of amount calculations to preserve precision.

### Request a Core address

Start each address request from its own user action after connecting. Wait for it to finish before opening another.

```js
const [receivingAddress] = await signer.requestAddress('receive')
const sendingAddresses = await signer.requestAddress('send')
```

`receive` offers one address for a payout or refund. `send` lets the user share addresses with spendable funds. Use those addresses to build an unsigned transaction, or pass one as `fromAddress` when requesting a payment. A pending request opens an approval window and resolves with the addresses the user shares. Repeating the same type for the same site, wallet and network within three minutes of a decision reuses that decision.

### Read the wallet balance

```js
const { signer } = window.dashPlatformExtension
const { balance, network } = await signer.getBalance()
const balanceDuffs = BigInt(balance)
```

The result contains the wallet's whole Core account balance in duffs and the active network. Reading it requires an approved connection and an initialized Core account public key (xpub). It opens no separate approval popup.

### Sign a message

Connect in a separate user action first. Use an address already shared by the wallet, or ask for a Core receiving address in a separate action. On a Sign click, use that address and a fresh challenge from your server. Include your site and the purpose in the message. The message must be non-empty and at most 4096 characters long, measured by JavaScript's `length`. The signing method checks that the address belongs to the wallet and prompts for approval of a new request.

```js
async function signChallenge (challenge, address) {
  const { signer } = window.dashPlatformExtension

  if (address == null) {
    throw new Error('Share a Core receiving address with this site first')
  }

  const message = `Sign in to ${window.location.origin}\nChallenge: ${challenge}`
  const result = await signer.signMessage(message, address)
  return { message, ...result }
}
```

The result includes the signing address and a base64 signature in Dash Core's signed-message format. For sign-in, reconstruct the expected message from the challenge issued for the current session. Verify the signature against that exact message and address with Dash Core's `verifymessage` or a compatible library, and accept the challenge only once.

### Sign a Core transaction

```js
async function signCorePayment (unsignedHex) {
  return await window.dashPlatformExtension.signer.signCoreTransaction(unsignedHex)
}
```

Build the unsigned transaction on the active network using unspent outputs from the shared sending addresses. Every input must reference an unspent output owned by the connected wallet. Include the recipient output and any change output when building the transaction. The extension checks the inputs and shows the decoded outputs and fee before signing.

The method returns `{ signedHex, txid }`. Your dApp is responsible for broadcasting `signedHex` if it wants the transaction sent.

To retry Core signing after a rejection, call `signCoreTransaction()` again from a new click with the same unsigned HEX. The extension asks for approval again. To retry message signing after a failure, issue a fresh challenge because the extension can reuse the stored result for the same message.

### Request a payment

```js
// Pass a previously shared sending address on the Pay click if a specific source is required.
async function payRecipient (recipientAddress, fromAddress) {
  const payment = await window.dashPlatformExtension.requestSendPayment({
    address: recipientAddress,
    amountDuffs: '11111', // 0.00011111 DASH
    fromAddress
  })

  if (payment.delivery === 'sent') {
    const coreTransaction = payment.transactions.find(transaction => transaction.type === 'core')
    console.log('Core transaction ID:', coreTransaction?.txid)
  }

  return payment
}
```

Use a Core recipient address on the wallet's active network. The supported route pays the recipient from the Core balance. Pass a positive integer string without leading zeros, greater than 546 duffs and at most 2,100,000,000,000,000 duffs. The recipient receives `amountDuffs` and the sender pays the fee on top.

Pass one address from `requestAddress('send')` as `fromAddress` to fund the payment from that address alone. The approval shows that address, the recipient, the amount, the network fee and the total. If the address cannot cover the amount and fee, the payment cannot proceed from it. Omit `fromAddress` to let the wallet choose inputs across the Core account.

The extension calculates the fee and change, and broadcasts after approval. The current Core route returns `delivery: 'sent'` once the transaction is broadcast or already known to the network. Use the `txid` of the `type: 'core'` entry in `transactions` to track confirmations. The shared result type reserves `delivery: 'queued'` for routes that pay the recipient later.

Each call creates a separate payment request. If communication with the extension fails after the confirmation window opens, check the payment's outcome before asking the user to pay again. The user may have approved it between status checks. The helper handles status polling and cancellation of unconfirmed requests.

## Choosing a network

You construct the SDK, so you choose the network: `new DashPlatformSDK({ network: 'testnet' })`.

`connect()` doesn't include the network. For a Core integration, read `network` from `signer.getBalance()` after connecting.

If your Platform dApp supports both networks, you can read the network from the same underlying call that `connect()` uses:

```js
const { signer } = window.dashPlatformExtension
const { network } = await signer.publicAPIClient.connectApp(window.location.origin)

const sdk = new DashPlatformSDK({ network })
```

> [!NOTE]
> `publicAPIClient` is an internal field, not part of the public API, and it may change. Call it only after `connect()` has resolved, since `network` is `null` until the site is approved.

## Handling errors

Most failures reject with an `Error`, but failures from the extension's message layer reject with a **plain string**. Always read the message defensively:

```js
try {
  await publishNote('Hello')
} catch (error) {
  const message = error?.message ?? String(error)
  console.error(message)
}
```

| Message | Meaning | What to do |
|---|---|---|
| `App connection was rejected` | The user clicked Reject or closed the connection popup | Let the user try again |
| `Transaction signing was rejected` | The user cancelled the approval | Let the user try again |
| `Internal error during singing the transaction` | Signing or broadcasting failed after approval. The spelling is what the extension currently returns, so don't match on it. | Rebuild with a fresh nonce and try again |
| `Application on url <origin> is not authorized` | The site isn't approved yet (string) | Call `connect()` first |
| `No wallet loaded in the extension` | The user has no wallet yet (string) | Ask them to create or import one |
| `State transition owner <id> is not granted to this application` | The transition's owner isn't one of the granted identities (string) | Use an identity returned by `connect()` |
| `Failed to receive state transition signing approval due timeout` | 3 minutes passed with no decision, or the popup was blocked or closed | Let the user try again |
| `Timed out waiting for response of <method>` | The extension didn't answer (string) | Ask the user to reload the page |
| `Core xpub is not initialized...` | The wallet lacks its Core account public key | On an older seed phrase wallet, ask the user to lock and unlock the extension with their password. A keystore wallet cannot derive a Core xpub |

> [!NOTE]
> Closing the Transaction Approval popup doesn't reject the promise. It stays pending until the 3-minute timeout, so don't lock your UI on it.

## Page requirements

The extension fails silently when a page doesn't meet these, so check them first if `window.dashPlatformExtension` never appears.

| Requirement | Why |
|---|---|
| Declare UTF-8 with `<meta charset="utf-8">` or the `Content-Type` header | Otherwise the injected bundle is misread and fails with `invalid block type` in the console |
| Allow `'wasm-unsafe-eval'` in `script-src` if the page has a Content Security Policy | Your own SDK uses WebAssembly, and a CSP without it blocks the SDK |
| Run in the top-level window | The extension isn't injected into iframes |
| Serve over `http` or `https` | Connections from other protocols, such as `file://`, are refused |
| Call `connect()` and `signAndBroadcast()` from a user action, such as a click | Browsers can block popups that don't follow a user action |

The signer the extension injects is about 13 KB and contains no WebAssembly, so it loads immediately. Heavy WASM now lives in your own bundled SDK and in the extension's own contexts, not on the page.

## Recipes

Each recipe assumes you've already called `connectWallet()` from the quickstart.

### Replace or delete a document

Fetch the existing document, then build the transition. Use `'replace'` or `'delete'` as the type:

```js
const [existing] = await sdk.documents.query(DATA_CONTRACT_ID, 'note', [['$id', '==', documentId]])
const nonce = await sdk.identities.getIdentityContractNonce(currentIdentity, DATA_CONTRACT_ID)

const transition = sdk.documents.createStateTransition(existing, 'delete', {
  identityContractNonce: nonce + 1n
})

await signer.signAndBroadcast(transition.hex())
```

### Transfer credits between identities

Identity-level transitions use the identity nonce rather than the contract nonce. 1 Dash is 100,000,000,000 credits.

```js
const nonce = await sdk.identities.getIdentityNonce(currentIdentity)

const transition = sdk.identities.createStateTransition('creditTransfer', {
  identityId: currentIdentity,
  recipientId,
  amount: 100000000n,
  identityNonce: nonce + 1n
})

await signer.signAndBroadcast(transition.hex())
```

### Read data

Queries need no signature or popup, only the SDK:

```js
const balance = await sdk.identities.getIdentityBalance(currentIdentity)
const notes = await sdk.documents.query(DATA_CONTRACT_ID, 'note')
```

The SDK repository has [examples](https://github.com/pshenmic/dash-platform-sdk/tree/master/docs/examples) for tokens, names, data contracts, voting and platform addresses.

## TypeScript

The extension doesn't publish a types package yet. Add these declarations to your project:

```ts
interface IdentityInfo {
  identifier: string
  type: 'regular' | 'masternode' | 'voting'
  proTxHash: string | null
}

interface WalletInfo {
  identities: IdentityInfo[]
  currentIdentity: string | null
  addresses: string[]
}

interface SignedStateTransitionData {
  signedHash: string
  signedBase64: string
}

interface ExtensionSigner {
  connect: () => Promise<WalletInfo>
  requestAddress: (type: 'receive' | 'send') => Promise<string[]>
  signAndBroadcast: (stateTransition: string) => Promise<SignedStateTransitionData>
  getBalance: () => Promise<{ balance: string, network: string }>
  signMessage: (message: string, address: string) => Promise<{ signature: string, address: string }>
  signCoreTransaction: (hex: string) => Promise<{ signedHex: string, txid: string }>
}

type PaymentTransaction =
  | { type: 'core', txid: string }
  | { type: 'platform', stateTransitionHash: string }

interface SendPaymentResult {
  id: string
  address: string
  amountDuffs: string
  delivery: 'sent' | 'queued'
  transactions: PaymentTransaction[]
}

export {}

declare global {
  interface Window {
    dashPlatformExtension?: {
      signer: ExtensionSigner
      requestSendPayment: (params: { address: string, amountDuffs: string, fromAddress?: string }) => Promise<SendPaymentResult>
    }
  }
}
```

## Test your integration

1. Install the extension and switch its network to **Testnet**.
2. Create or import a wallet with a funded testnet identity.
3. Run your dApp locally. `http://localhost` works.
4. Go through these cases:
   - Connect and approve, then reload the page. There should be no second popup.
   - Connect and reject. Your UI should recover.
   - Sign and approve, then look the hash up on [Platform Explorer](https://testnet.platform-explorer.com).
   - Sign and cancel. Your UI should recover.
   - Open the page without the extension installed. Your UI should offer an install link.

### Test a Core integration

1. Load a build with the L1 APIs and approval screens. Switch to **Testnet**, use a seed phrase wallet with a funded Core balance, and open the dApp on `http://localhost`.
2. Connect and approve with a Core-only wallet. Expect no addresses in the first connection response. Call `connect()` again and verify that approval is restored without a popup.
3. Ask for a receiving address and approve it. Ask for sending addresses and select the ones to spend from. Check that the site receives exactly what was shared. Disconnect the site in Connected Websites and verify that connecting prompts again.
4. Read the balance and verify the network. Sign a message with a shared Core address and verify the signature. Approve an unsigned transaction built with a UTXO from one of the shared sending addresses and check the returned `signedHex` and `txid`.
5. Reject a payment request. Then send a small Testnet payment to a Core address you control with one shared sending address as `fromAddress`. Verify that **Pay from** shows that address and that every input in the explorer belongs to it. Repeat without a source and verify that the prompt shows **Core balance**.
6. With more DASH elsewhere in the wallet, request a payment that exceeds the selected address's balance. Verify that the popup explains the shortfall and blocks the send. Try again with an amount the address can cover.

## Using your own SDK

Building and querying transitions needs the SDK, which you install yourself. That also gives you your own version and types, independent of the extension's release cycle:

```bash
npm install dash-platform-sdk
```

```js
import { DashPlatformSDK } from 'dash-platform-sdk'

const sdk = new DashPlatformSDK({ network: 'testnet' })
```

Your instance has its own WebAssembly classes, which is why the signer takes `transition.hex()` rather than the object.

For the underlying message protocol, see [API.md](../API.md).
