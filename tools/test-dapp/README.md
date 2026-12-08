# Dash Extension Test dApp

Use this dApp to test the extension's public API for Dash Core (L1).

## Getting started

1. From the repository root, install dependencies with `yarn install`, build the extension with `yarn build`, and start the dApp with `yarn test:dapp`. The dApp uses the repository's `dash-core-sdk` dependency.
2. In Chrome, open `chrome://extensions` and enable **Developer mode**. Click **Load unpacked** and select the `dist` folder. If you already loaded the extension from that folder, click **Reload**.
3. Select **Testnet** in the extension and unlock a wallet created or imported with a seed phrase. You need testnet DASH to find UTXOs, sign transactions built from them, and test payments.
4. In the same Chrome profile, open [http://127.0.0.1:4178/](http://127.0.0.1:4178/). If Chrome blocks confirmation windows, allow pop-ups for this site.

You can also run `node tools/test-dapp/server.mjs` from the repository root or `node server.mjs` from the dApp directory. The server listens only on `127.0.0.1`. To change the port on macOS or Linux, run `TEST_DAPP_PORT=4179 yarn test:dapp`. Open the URL printed in the terminal and connect your wallet on that port. Press `Ctrl+C` to stop the server.

## Manual testing in Chrome

| Scenario | Steps and expected results |
|---|---|
| Connect | Click **Connect wallet** and approve the connection. The API log shows the connection details. To reopen the connection dialog, remove this site from **Connected Websites**. |
| Core balance | Click **Read balance**. Check the log for `balance` in duffs and `network`. |
| Receiving address | Click **Request receiving address**. Check the address and the copy button in the dialog. Click **Share Address** and check that the log shows an array with one address. |
| Sending addresses | Click **Request sending addresses**. Check the balance, select one or more addresses, and approve the request. Check that the log and the **Pay from** list show the selected addresses. Use an unfunded wallet to check the empty state. |
| Message signing | Use a shared address and click **Request message signature**. After approval, check the log for the address and signature. Click **New message** to generate different text for another request. |
| Build and sign a Core transaction | Expand **Build an unsigned testnet transaction**. After sharing sending addresses, click **Find UTXO** or enter the output details manually. Enter the recipient and a change address if needed. Click **Build HEX** or paste existing unsigned HEX. Request a signature and review the outputs and fee. After approval, check the log for `signedHex`, `txid`, and the copy button. |
| Cancel and retry signing | Request a signature for valid unsigned HEX, click **Cancel** in the extension, and wait for the error in the log. Keep the same HEX and click **Request transaction signature** again. The extension should open a new confirmation dialog. Approve the request and check the log for `signedHex` and `txid`. |
| Transaction parsing error | Click **Fill in HEX with no inputs**, then request a transaction signature. Check that the extension shows an error and lets you dismiss the request with **Close**. |
| Payment from wallet balance | Select **Use wallet balance automatically** (`requestTransfer` without `fromAddress`). The dialog should show **Core balance** under **Pay from**. Click **Cancel** to test cancellation or **Send** to test broadcasting. After clicking **Send**, check the `txid` in the log and look up the transaction in Testnet Dashscan. |
| Payment from a selected address | Select a shared address under **Pay from** (`fromAddress`). Review the payment source, recipient, amount, fee, and total. After clicking **Send**, look up the `txid` and confirm that all inputs come from the selected address. |
| Insufficient funds and refresh | Request an amount above the selected address's balance. Check the message and the **Cancel** and **Refresh** buttons. Keep the dialog open and fund the address from another address, for example using a second dApp tab. Wait for confirmation and click **Refresh**. Once the balance covers the amount and fee, the dialog shows **Send** and a password field. The request expires after 10 minutes. |
| Network restriction | Connect the dApp to a mainnet wallet and request a payment. Check for a testnet-only error in the log. The payment dialog should stay closed. |

After approving or declining an address request, wait three minutes before opening another address request dialog. If you dismiss the dialog with its close button, you can retry immediately.

The transaction builder generates unsigned HEX locally. UTXO lookup sends the shared sending addresses to Testnet Dashscan. Message signing and `signCoreTransaction()` only return results to the log. Clicking **Send** in the `requestTransfer()` dialog broadcasts a real testnet payment. To test it, you can use your own receiving address and a small amount such as `10000` duffs (`0.0001 DASH`).
