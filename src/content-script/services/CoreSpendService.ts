import { DashCoreSDK, Output, PrivateKey, Transaction } from 'dash-core-sdk'
import { DashPlatformSDK } from 'dash-platform-sdk'
import { Wallet } from '../../types/Wallet'
import { CoreAddressChain } from '../../types/enums/CoreAddressChain'
import { CoreAddressEntry, deriveCoreAddressesFromXpub, deriveCoreAddressKeyAtIndex } from '../../utils/coreAddresses'
import { buildCoreTransfer, CoreTransferOutput, CoreUtxoSelection, maxCoreSpend, selectCoreUtxos } from '../../utils/coreTransfer'
import { bytesToHex, deriveWalletHdKey, hexToBytes } from '../../utils'
import { CoreWalletUtxo } from './CoreExplorerService'
import { CoreTransactionSummary } from '../../types/CoreTransactionSignature'
import { CoreUtxosService } from './CoreUtxosService'

export interface CoreOutpoint {
  txid: string
  vout: number
}

export interface PlanCoreSpendParams {
  wallet: Wallet
  xpub: string
  // One output per recipient, in this order; change, when there is any, comes
  // after them.
  outputs: CoreTransferOutput[]
  account?: number
  // Spend only this address of the wallet; without it the whole account pays.
  fromAddress?: string
  // Spend exactly these outputs of the wallet, in this order - coin control.
  // Anything not in the spendable set is refused.
  inputs?: CoreOutpoint[]
  // Where the change goes; must be an address of this wallet. Without it the
  // next free address on the internal chain is used.
  changeAddress?: string
  // Pay out everything the inputs hold, less the fee, to the single output -
  // what a Max button does. The output's own amount is then ignored.
  sendMax?: boolean
}

export interface PrepareCoreSpendParams extends PlanCoreSpendParams {
  password: string
}

// What a spend would cost, worked out without signing anything.
export interface CoreSpendPlan {
  // The outputs as they will be paid: the same ones asked for, except under
  // `sendMax`, where the single amount is the most the inputs can pay.
  outputs: CoreTransferOutput[]
  inputs: CoreWalletUtxo[]
  totalInDuffs: bigint
  amountDuffs: bigint
  feeDuffs: bigint
  changeDuffs: bigint
  changeAddress: string
  // The largest total the inputs this spend could draw on can pay out, across
  // the same number of outputs. What a Max button offers.
  maxSendableDuffs: bigint
  owned: Map<string, CoreAddressEntry>
}

// A signed transaction that nothing on the network knows about yet.
export interface PreparedCoreSpend {
  transaction: Transaction
  txid: string
  // What it pays, as it pays it: under `sendMax` the amount here is the one that
  // was worked out, not the one asked for.
  outputs: CoreTransferOutput[]
  inputs: CoreWalletUtxo[]
  amountDuffs: bigint
  feeDuffs: bigint
  changeDuffs: bigint
  // null when the leftover was too small to pay for its own output and went to
  // the fee instead.
  changeAddress: string | null
  fromAddresses: string[]
}

/**
 * Paying out of the wallet's own Core (L1) outputs, in two steps: `prepare`
 * selects the inputs and signs, `broadcast` sends the result to the network and
 * records what it spent.
 *
 * The split is what makes a chained operation safe to repeat. An operation that
 * pays an address and then does something with that payment - funding an asset
 * lock, say - knows the txid before anything is on chain, and can write down
 * what it is about to do first. Without that, an interruption between the
 * payment and the next step would leave coins at an address nobody comes back
 * to.
 */
// The wallet's own outputs the caller picked, in the order it picked them. An
// outpoint that is not spendable is named rather than silently dropped: the
// caller chose it from a list and has to learn that the list moved on.
const pickOutpoints = (spendable: CoreWalletUtxo[], chosen: CoreOutpoint[]): CoreWalletUtxo[] => {
  const byOutpoint = new Map(spendable.map(utxo => [`${utxo.txid}:${utxo.vout}`, utxo]))

  return chosen.map(outpoint => {
    const utxo = byOutpoint.get(`${outpoint.txid}:${outpoint.vout}`)

    if (utxo == null) {
      throw new Error(`Output ${outpoint.txid}:${outpoint.vout.toString()} is not among this wallet's spendable outputs`)
    }

    return utxo
  })
}

export class CoreSpendService {
  sdk: DashPlatformSDK
  coreSDK: DashCoreSDK
  coreUtxos: CoreUtxosService

  constructor (sdk: DashPlatformSDK, coreSDK: DashCoreSDK, coreUtxos: CoreUtxosService) {
    this.sdk = sdk
    this.coreSDK = coreSDK
    this.coreUtxos = coreUtxos
  }

  // Coin selection and fee, with nothing signed and nothing sent. The same
  // numbers `prepare` goes on to use, so an amount estimated here is the amount
  // that gets paid.
  async plan (params: PlanCoreSpendParams): Promise<CoreSpendPlan> {
    const { wallet, xpub, outputs, fromAddress } = params
    const account = params.account ?? 0

    const { utxos, owned, nextUnused } = await this.coreUtxos.spendable(
      wallet, xpub, account, fromAddress != null ? [fromAddress] : undefined
    )

    if (utxos.length === 0) {
      throw new Error(fromAddress != null
        ? `Core address ${fromAddress} has no unspent outputs`
        : 'This wallet has no unspent Core outputs to spend')
    }

    const spendable = params.inputs != null ? pickOutpoints(utxos, params.inputs) : utxos

    // Under sendMax the amount is not the caller's to give: it is whatever the
    // inputs hold once the fee of spending all of them is paid.
    const effectiveOutputs = params.sendMax === true
      ? [{ address: outputs[0].address, amountDuffs: maxCoreSpend(spendable, 1) }]
      : outputs

    const amountDuffs = effectiveOutputs.reduce((sum, output) => sum + output.amountDuffs, 0n)

    let selection: CoreUtxoSelection

    try {
      selection = selectCoreUtxos(spendable, amountDuffs, effectiveOutputs.length)
    } catch (e) {
      // Say which address fell short. Without this the caller is told the
      // account is short, when the account may hold plenty elsewhere.
      if (fromAddress == null) {
        throw e
      }

      throw new Error(`${e instanceof Error ? e.message : String(e)} on ${fromAddress}`)
    }

    // Change goes to the next free address on the internal chain unless the
    // caller names one of ours. Two sends in a row can reuse it: the explorer
    // only lists mined outputs, so the first change output is invisible until it
    // is in a block.
    const changeAddress = params.changeAddress ?? deriveCoreAddressesFromXpub(
      this.sdk, xpub, wallet.network, account, CoreAddressChain.change, 1, nextUnused.change
    )[0].address

    if (!owned.has(changeAddress)) {
      throw new Error(`Change address ${changeAddress} is not one of this wallet's own addresses`)
    }

    return {
      outputs: effectiveOutputs,
      inputs: selection.inputs,
      totalInDuffs: selection.totalIn,
      amountDuffs,
      feeDuffs: selection.fee,
      changeDuffs: selection.change,
      changeAddress,
      maxSendableDuffs: maxCoreSpend(spendable, effectiveOutputs.length),
      owned
    }
  }

  async prepare (params: PrepareCoreSpendParams): Promise<PreparedCoreSpend> {
    const { wallet, password } = params

    const plan = await this.plan(params)
    const { inputs, amountDuffs, feeDuffs, changeDuffs, changeAddress, owned } = plan
    const account = params.account ?? 0

    const transaction = buildCoreTransfer(
      inputs, plan.outputs, changeAddress, changeDuffs, wallet.network
    )

    // One decryption of the seed for the whole transaction, then one key per
    // input in the order Transaction.sign expects.
    const walletHdKey = deriveWalletHdKey(wallet, password, this.sdk)
    const privateKeys: PrivateKey[] = []

    for (const utxo of inputs) {
      const entry = owned.get(utxo.address) as CoreAddressEntry
      const privateKey = await deriveCoreAddressKeyAtIndex(
        walletHdKey, wallet.network, account, entry.chain, entry.index, this.sdk
      )

      // The xpub the address was listed from and the seed signing for it must
      // agree. If they do not, the signature is invalid and the inputs are spent
      // on a transaction nobody will relay - so refuse before broadcasting.
      if (privateKey.getAddress() !== utxo.address) {
        throw new Error(`Derived key does not match Core address ${utxo.address}: the stored xpub and the wallet seed disagree`)
      }

      privateKeys.push(privateKey)
    }

    transaction.sign(privateKeys)

    return {
      transaction,
      txid: transaction.hash(),
      outputs: plan.outputs,
      inputs,
      amountDuffs,
      feeDuffs,
      changeDuffs,
      // The change output is built last, so it is the final one whenever there
      // is one at all.
      changeAddress: changeDuffs > 0n ? changeAddress : null,
      fromAddresses: [...new Set(inputs.map(utxo => utxo.address))]
    }
  }

  /**
   * Reads a transaction somebody else built, against this wallet's own coins.
   *
   * Everything shown to the user comes from here rather than from whoever sent
   * it: the amounts spent are the wallet's own unspent outputs, and the
   * recipients are decoded from the very bytes that will be signed. An input
   * the wallet does not own is refused - there is no key for it, so what would
   * come back is a half-signed transaction the website cannot use, and the
   * amount leaving the wallet could not be stated.
   */
  async inspectForeignTransaction (wallet: Wallet, xpub: string, hex: string, account: number = 0): Promise<{
    transaction: Transaction
    summary: CoreTransactionSummary
    owned: Map<string, CoreAddressEntry>
    inputs: CoreWalletUtxo[]
  }> {
    if (!/^(?:[0-9a-f]{2})+$/i.test(hex)) {
      throw new Error('Invalid transaction hex')
    }
    const transaction = Transaction.fromHex(hex)
    if (transaction.type !== 0 || transaction.extraPayload != null) {
      throw new Error('Only standard Core transactions can be signed')
    }
    if (bytesToHex(transaction.bytes()) !== hex.toLowerCase()) {
      throw new Error('Transaction contains unsupported or trailing bytes')
    }

    if (transaction.inputs.length === 0) {
      throw new Error('The transaction spends nothing')
    }

    if (transaction.outputs.length === 0) {
      throw new Error('The transaction has no outputs')
    }

    const { utxos, owned } = await this.coreUtxos.spendable(wallet, xpub, account)
    const byOutpoint = new Map(utxos.map(utxo => [`${utxo.txid}:${utxo.vout}`, utxo]))

    const inputs: CoreWalletUtxo[] = []
    const seenOutpoints = new Set<string>()

    for (const input of transaction.inputs) {
      const outpoint = `${input.getTxIdHex()}:${input.vOut}`
      if (seenOutpoints.has(outpoint)) {
        throw new Error(`Duplicate transaction input: ${outpoint}`)
      }
      seenOutpoints.add(outpoint)
      const utxo = byOutpoint.get(outpoint)

      if (utxo == null) {
        throw new Error(`Input ${input.getTxIdHex()}:${input.vOut} is not an unspent output of this wallet`)
      }

      // Before it is signed, an input carries the locking script of the output
      // it spends: that is the script code the signature commits to. So the
      // only two shapes that can be signed here are that script, or nothing at
      // all, which is filled in. Anything else is a signature already on it -
      // from somebody else, or from this request answered twice - and those are
      // no longer the bytes the user is being shown.
      const lockingScript = Output.createP2PKH(0n, utxo.address).script
      const present = input.scriptSig.bytes()

      if (present.length === 0) {
        input.scriptSig = lockingScript
      } else if (bytesToHex(present) !== bytesToHex(lockingScript.bytes())) {
        throw new Error(`Input ${input.getTxIdHex()}:${input.vOut} is already signed, or does not spend ${utxo.address}`)
      }

      inputs.push(utxo)
    }

    const spent = inputs.reduce((total, utxo) => total + utxo.amount, 0n)
    const sent = transaction.outputs.reduce((total, output) => total + output.satoshis, 0n)

    if (sent > spent) {
      throw new Error('The transaction pays out more than its inputs hold')
    }

    const recipients = transaction.outputs.map(output => {
      const address = output.getAddress(wallet.network) ?? null

      return {
        address,
        amountDuffs: output.satoshis.toString(),
        ours: address != null && owned.has(address)
      }
    })

    return {
      transaction,
      owned,
      inputs,
      summary: {
        sources: inputs.map(utxo => ({
          txid: utxo.txid, vout: utxo.vout, address: utxo.address, amountDuffs: utxo.amount.toString()
        })),
        recipients,
        spentDuffs: spent.toString(),
        sentDuffs: sent.toString(),
        feeDuffs: (spent - sent).toString()
      }
    }
  }

  /**
   * Signs a transaction somebody else built with the keys of the wallet's own
   * inputs, and hands back the bytes. Nothing is broadcast: whoever asked for
   * the signature sends it.
   */
  async signForeignTransaction (wallet: Wallet, password: string, hex: string, xpub: string, account: number = 0): Promise<{ hex: string, txid: string }> {
    const { transaction, inputs, owned } = await this.inspectForeignTransaction(wallet, xpub, hex, account)

    const walletHdKey = deriveWalletHdKey(wallet, password, this.sdk)
    const privateKeys: PrivateKey[] = []

    for (const utxo of inputs) {
      const entry = owned.get(utxo.address) as CoreAddressEntry
      const privateKey = await deriveCoreAddressKeyAtIndex(
        walletHdKey, wallet.network, account, entry.chain, entry.index, this.sdk
      )

      // The same check a spend of our own makes: a key that does not match the
      // address it was listed under signs something no node will relay.
      if (privateKey.getAddress() !== utxo.address) {
        throw new Error(`Derived key does not match Core address ${utxo.address}: the stored xpub and the wallet seed disagree`)
      }

      privateKeys.push(privateKey)
    }

    transaction.sign(privateKeys)

    return { hex: transaction.hex(), txid: transaction.hash() }
  }

  // Sends a prepared transaction to the network.
  async broadcast (prepared: PreparedCoreSpend): Promise<void> {
    await this.coreSDK.broadcastTransaction(prepared.transaction.bytes())
  }

  // True once the network has the transaction, in a block or in its mempool.
  // A node that cannot answer is not an answer, so a failure reads as unknown
  // and the caller decides what to do about it.
  async isBroadcast (txid: string): Promise<boolean> {
    return await this.coreSDK.getTransaction(txid).then(() => true, () => false)
  }

  // Sends a payment an earlier attempt signed and wrote down. It is the same
  // transaction byte for byte, so the network either takes it or reports it as
  // one it already has, and both mean the money is on its way.
  async rebroadcast (txid: string, txHex: string): Promise<void> {
    try {
      await this.coreSDK.broadcastTransaction(hexToBytes(txHex))
    } catch (e) {
      if (!await this.isBroadcast(txid)) {
        throw e
      }
    }
  }
}
