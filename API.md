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
## `signer.signMessage()`

```ts
signMessage (message: string, address: string): Promise<MessageSignatureResult>

interface MessageSignatureResult {
  signature: string // base64
  address: string   // the address it was made with
}
```

Asks the user to sign a message with the key of one of the wallet's Core addresses, proving they hold it. Opens an approval popup and polls every 500 ms until they decide, the same way connecting does.

The signature is the Dash standard message format: the same bytes `signmessage` produces in Dash Core. Verify it as you would any Dash signed message - `verifymessage`, or recovering the signer and comparing the address - against the message exactly as you sent it. The magic prefix that format carries is a domain separator: no transaction hashes anything starting with it, so this method cannot be talked into signing a payment.

The address must be one the wallet derives; anything else is refused when the user approves. Put your own challenge in the message: the format has no room for the origin, so nothing else stops a signature being shown to another site.

**Rejects** with `Message signing was rejected` if the user says no or closes the popup, and a timeout error after 3 minutes.

## `signer.signCoreTransaction()`

```ts
signCoreTransaction (hex: string): Promise<SignedCoreTransaction>

interface SignedCoreTransaction {
  signedHex: string // the transaction with this wallet's signatures
  txid: string      // its id on the network, once you send it
}
```

Asks the user to sign a Core (L1) transaction your site built. Opens the extension's approval window, resolves with the signed bytes, and rejects when the user declines or closes it.

After a rejection, call `signCoreTransaction()` again from a new user click with the same unsigned HEX to open a new approval window.

**Nothing is broadcast.** Sending the transaction is yours to do, which is the difference from `requestTransfer({ address, amountDuffs, fromAddress })`, where the extension builds and sends the payment itself.

Every input must be an unspent output of the connected wallet: there is no key for anything else, and a half-signed transaction would be no use to you. An input may carry the locking script of the output it spends, which is what the signature commits to, or nothing at all - the extension fills that in. An input carrying anything else is refused as already signed.

The bytes must be an ordinary transaction and must be exactly what they claim: a special transaction type or extra payload, anything that does not serialize back to what you sent, the same input listed twice, and a transaction with no inputs or no outputs are all refused before the user is asked.

Nothing about the transaction is taken on your word. The extension decodes it, prices every input from its own unspent outputs, and shows the user what leaves which address, where it goes, and what is left as the fee. If the two of you disagree about any of that, the user sees the extension's version.

**Rejects** with `Transaction signing was rejected` if the user says no or closes the window, `Input <txid>:<vout> is not an unspent output of this wallet`, `Input <txid>:<vout> is already signed, or does not spend <address>`, `The transaction pays out more than its inputs hold`, and a timeout error after 3 minutes.

## `dashPlatformExtension.requestTransfer()`

```ts
requestTransfer (params: { address: string, amountDuffs: string, fromAddress?: string }): Promise<TransferResult>

interface TransferResult {
  id: string            // this payment, as the extension named it
  address: string       // the recipient
  amountDuffs: string   // what the recipient receives; fees come on top
  txid: string          // the Core transaction that paid it
}
```

Asks the user to pay an address. Opens the extension's confirmation window, resolves once the payment is on the network, and rejects when the user declines, closes the window, or the payment cannot be made.

`address` must be a Core address of the wallet's current network. A Core address of the other network is refused as such, and anything else as not being a Core address of this network. `amountDuffs` is a positive integer string of duffs, what the recipient receives - the sender pays the fee on top, and the user sees it before confirming.

`fromAddress` is optional: name one of the wallet's own Core addresses and the payment is funded from its outputs alone, which is what a website spends with after `requestAddress('send')`. Leave it out and the wallet picks inputs across the account. Change goes to the wallet's own internal chain either way.

The address is bound to the request when it is made, so the user confirms it along with the recipient and the amount, and it is shown on the confirmation screen. If that one address does not cover the amount and the fee, the payment is refused by name, with what it holds and what was needed; a website that hits this can ask again without `fromAddress`.

Every call is a payment of its own. The same address and amount asked for twice are two payments and two confirmations.

There is no second method for the result. This one waits: the page polls `GET_TRANSFER_STATUS` every 500 ms and posts `CANCEL_TRANSFER_REQUEST` when its window closes or the request expires. Those two messages are the transport of this method, not an API of their own - nothing on `window.dashPlatformExtension` calls them. They are answered for the origin that made the request, so a page that no longer holds the promise - a reload, or a confirmed payment past its 30 minute limit - can still ask by id what became of it, which is the way to find out instead of paying twice.

**Rejects** with `Payment was rejected: the confirmation window was closed`, `Payment request expired before it was confirmed`, `Payment request was cancelled because the wallet or network changed`, or whatever stopped the payment itself. A rejection means nothing was paid, with one exception: if a confirmed payment is still running when the website stops waiting, the error says so rather than claiming it failed.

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
| `The current wallet cannot make payments: it has no seed phrase` | `requestTransfer` on a keystore wallet |
| `<address> is not a <network> Core address` | Only a Core address of the wallet's network can be paid |
| `<address> is a <network> Core address, but the wallet is on <network>` | A Core address of the other network |
| `Payment request <id> not found` | Unknown payment, or one another origin made |
| `hex must be an even number of hexadecimal characters` | `signCoreTransaction` was not given transaction bytes |
| `Signing a transaction is only supported for a seedphrase wallet` | The wallet holds no seed to derive input keys from |
| `No wallet loaded in the extension` | The user has no wallet |
| `State transition has no owner identity to check the connection against` | For example, an identity creation transition |
| `State transition owner <id> is not granted to this application` | The owner isn't a granted identity |
| `Message is too long: <n> characters, maximum <max>` | The message is past what the approval screen will show |
| `Core address <address> is not one of this wallet's own addresses` | `signMessage` named an address the wallet does not derive |

## Internal API

The popup and the extension's backend use a separate private API over `chrome.runtime` messaging. Web pages can't reach it and it isn't a stable contract. Its methods are listed in [`src/types/enums/MessagingMethods.ts`](src/types/enums/MessagingMethods.ts).

The approval screen a `REQUEST_ADDRESS` opens uses three of them:

| Method | Payload | Answers |
|---|---|---|
| `GET_ADDRESS_REQUEST` | `{ id }` | the request, and `candidates`: the addresses it may be granted, each with `balanceDuffs` and its `chain` (`receiving` or `change`, for the screen to label). `candidates` is `null` when they cannot be read, and `request.error` says why |
| `APPROVE_ADDRESS_REQUEST` | `{ id, addresses }` | the granted request. The addresses are checked against the candidates again here, so one the wallet would not offer is refused however the screen asked. A `receive` request grants exactly one |
| `REJECT_ADDRESS_REQUEST` | `{ id }` | the rejected request |

None of them takes a password: nothing is signed, and the addresses come from the cached account xpub.
