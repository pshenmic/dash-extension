# Dash Extension API reference

The reference for what a web page can call. Most dApps should follow the [integration guide](docs/INTEGRATION.md) and use `window.dashPlatformExtension.signer`, which wraps everything below.

## Page globals

| Global | Available | Type |
|---|---|---|
| `window.dashPlatformExtension` | Shortly after page load | `{ signer: ExtensionSigner }` |

The signer is the only thing the extension puts on the page. Build your transitions with your own copy of [dash-platform-sdk](https://github.com/pshenmic/dash-platform-sdk) — see the [integration guide](docs/INTEGRATION.md).

> The extension no longer injects an SDK. It used to add `window.dashPlatformSDK` on approved sites; that global is gone. Its WASM needed `crossOriginIsolated`, which a third-party page does not have.

## `signer.connect()`

```ts
connect (): Promise<WalletInfo>

interface WalletInfo {
  identities: IdentityInfo[]
  currentIdentity: string | null
}

interface IdentityInfo {
  identifier: string
  type: 'regular' | 'masternode' | 'voting'
  proTxHash: string | null
}
```

Asks to connect the current origin. Opens an approval popup if the origin has no decision yet, and polls every 500 ms until the user decides.

`currentIdentity` is the wallet's current identity if the site was granted it, otherwise the first granted identity.

**Rejects** with `App connection was rejected` if the user rejects or closes the popup, or with a timeout error after 3 minutes.

## `signer.getCoreBalance()`

```ts
getCoreBalance (): Promise<CoreBalance>

interface CoreBalance {
  balance: string // duffs of the whole wallet account
  network: string
}
```

How much the wallet holds on Core. It is named after the layer because the wallet also holds credits on Platform and notes in its shielded pool; this method reads neither. Needs an approved connection: an origin the user has not connected is refused like every other method.

`balance` is a string because `bigint` does not cross the messaging boundary; parse it with `BigInt(...)`. It covers the wallet's whole Core account, not one address, and the explorer indexes the mempool, so a payment made a moment ago is already in it.

Nothing else about the wallet comes back: the transaction count, the used addresses and the explorer's next free index stay inside the extension.

## `signer.signAndBroadcast()`

```ts
signAndBroadcast (stateTransition: string): Promise<SignedStateTransitionData>

interface SignedStateTransitionData {
  signedHash: string // hash of the signed transition: its id on the network
  signedBase64: string // the transition as it was signed
}
```

Asks the user to sign a state transition, then broadcasts it and waits for the result.

| Input | Notes |
|---|---|
| `string` | Hex or base64. Serialize your own transition first — a `StateTransitionWASM` object is not accepted, because the signer no longer bundles one. |

**Resolves** with the transition that was signed and broadcast. It is already confirmed; you do not need to send it again.

Take the transaction hash from the result rather than computing it yourself:

```js
const signed = await signer.signAndBroadcast(transition.hex())

signed.signedHash // signed transaction hash
```

`signedBase64` is the transition the extension broadcast, so a caller that passed a serialized transition it did not build itself still gets the bytes and the hash back. The signature and its key id are not reported separately: they are only useful for assembling a transition to broadcast later, and this one is already out.

**Rejects** with:

- `Transaction signing was rejected` if the user cancels.
- `Internal error during singing the transaction` if signing or broadcasting fails.
- `The extension approved the transition but did not report what it signed` if the approval carries no signed transition.
- `Failed to receive state transition signing approval due timeout` after 3 minutes without a decision.

## `signer.requestAddress()`

```ts
requestAddress (type: 'receive' | 'send'): Promise<string[]>
```

Asks the user for an address of their wallet. Connecting grants none: a website that needs one asks here, when it needs it, and the user decides then.

| `type` | What the user is asked | What you get |
|---|---|---|
| `receive` | one address to be paid, the first that has not been paid to yet | an array of one address |
| `send` | which of their addresses this website may spend from, listed largest balance first, change included and marked as such | the addresses they picked, in the order they were offered |

**Resolves** with the addresses that were granted, and nothing else. No balance crosses this boundary: the figures that help the user choose stay on the approval screen. Read the outputs of a granted address from a block explorer, the same way a Bitcoin site works with a PSBT.

A `send` grant is what you build a transaction from, for the wallet to sign. If the wallet is to pay instead, you do not need an address at all - it picks the outputs itself.

`receive` never offers a change address: that address is handed to a payer, and change is not for that. `send` does offer them, because that is where a used wallet keeps most of its money, and because a transaction you build spending an output carries that output's address anyway. Send the change of a transaction you build back to one of the addresses you were granted.

**Rejects** with:

- `The address request was rejected` if the user says no or closes the window.
- `Failed to receive an address due timeout` after 3 minutes without a decision.
- whatever went wrong inside the extension, such as `Core xpub is not initialized...` for a wallet that has not derived its Core account yet.

```js
const [refundAddress] = await signer.requestAddress('receive')
const sources = await signer.requestAddress('send')
```

## Message protocol

The signer talks to the extension's content script through `window.postMessage`. You only need this level if you aren't using the signer.

```ts
interface EventData {
  id: string // matches a response to its request
  context: 'dash-extension'
  type: 'request' | 'response' | 'event'
  method: string
  payload?: any
  error?: string | null
}
```

The extension uses the origin reported by the browser, never one named in a message, to decide what a page may do. A page that isn't approved can only call `CONNECT_APP`.

### `CONNECT_APP`

The payload's `url` must exactly equal the calling page's origin.

```ts
// Request payload
{ url: string }

// Response payload
{
  redirectUrl: string // the approval page to open
  status: 'pending' | 'approved' | 'rejected' | 'error'
  identities: IdentityInfo[] // empty until approved
  currentIdentity: string | null
  network: string | null // null until approved
}
```

Calling it again after a rejection starts a new `pending` request.

### `REQUEST_STATE_TRANSITION_APPROVAL`

The transition's owner must be an identity granted to the calling origin.

```ts
// Request payload
{ base64: string } // serialized state transition

// Response payload
{
  redirectUrl: string // the approval page to open
  stateTransition: {
    unsignedHash: string
    signedHash: string | null
    unsigned: string
    signed: string | null // the transition as it was signed, base64
    signature: string | null // hex
    signaturePublicKeyId: number | null
    status: 'pending' | 'approved' | 'rejected' | 'error'
    error: string | null
    origin: string | null // the calling origin, shown on the approval screen
  }
}
```

Repeating a request with the same transition returns its current status, which is how the signer polls for a decision.

A transition is accepted only when it deserializes, its owner is granted to the calling origin, it is not already signed, and it fits `MAX_STATE_TRANSITION_SIZE_BASE64` (512 KiB of base64). The extension keeps a bounded number of them per wallet and forgets pending entries after an hour and resolved ones after a day.

### `GET_CORE_BALANCE`

```ts
// Request payload
{}

// Response payload
{
  balance: string // duffs of the whole Core account
  network: string
}
```

Needs an approved connection. The wallet uses this same method name on its own internal bus, where it is answered with the full account summary; a page is answered with the two fields above and nothing else. The two buses have their own handler tables, so a page cannot reach the wallet's answer.
### `REQUEST_ADDRESS`

```ts
// Request payload
{ type: 'receive' | 'send' }

// Response payload
{
  redirectUrl: string // the approval page to open
  request: {
    id: string
    origin: string // the calling origin, shown on the approval screen
    type: 'receive' | 'send'
    status: 'pending' | 'approved' | 'rejected' | 'error'
    addresses: string[] | null // what the user granted, null until they approve
    error: string | null
  }
}
```

Repeating a request of the same type returns its current status, which is how the signer polls for a decision: the ask is found again by the origin, the type and the wallet, so one question is open at a time and a poll never opens a second window.

A pending request is forgotten after an hour, an answered one after three minutes - past the page's own timeout nobody is waiting for that answer, and the next ask is a new question for the user. The extension keeps a bounded number of requests per wallet.

### `content-script-ready` event

The content script posts this message, with `type: 'event'`, once it can accept requests. The `window.dashPlatformExtension` global can arrive after it, so don't use this event to detect the global.

### Errors

A failed request produces a `response` message with `payload: null` and the reason in `error`:

| Error | Cause |
|---|---|
| `Application on url <origin> is not authorized` | The origin isn't approved |
| `Could not find handler for method <method>` | Unknown method |
| `Invalid payload: <reason>` | The payload failed validation |
| `Connection must be requested for the calling origin <origin>` | `url` doesn't match the page's origin |
| `No wallet loaded in the extension` | The user has no wallet |
| `State transition has no owner identity to check the connection against` | For example, an identity creation transition |
| `State transition owner <id> is not granted to this application` | The owner isn't a granted identity |

## Internal API

The popup and the extension's backend use a separate private API over `chrome.runtime` messaging. Web pages can't reach it and it isn't a stable contract. Its methods are listed in [`src/types/enums/MessagingMethods.ts`](src/types/enums/MessagingMethods.ts).

The approval screen a `REQUEST_ADDRESS` opens uses three of them:

| Method | Payload | Answers |
|---|---|---|
| `GET_ADDRESS_REQUEST` | `{ id }` | the request, and `candidates`: the addresses it may be granted, each with `balanceDuffs` and its `chain` (`receiving` or `change`, for the screen to label). `candidates` is `null` when they cannot be read, and `request.error` says why |
| `APPROVE_ADDRESS_REQUEST` | `{ id, addresses }` | the granted request. The addresses are checked against the candidates again here, so one the wallet would not offer is refused however the screen asked. A `receive` request grants exactly one |
| `REJECT_ADDRESS_REQUEST` | `{ id }` | the rejected request |

None of them takes a password: nothing is signed, and the addresses come from the cached account xpub.

The id a queued request is known by is opaque and belongs to that request alone: asking again while it is waiting returns the same one, but a request that expired is replaced by a new one under a different id, and the old id answers nothing. A screen holding an id that is gone should send the user back to the website to ask again.
