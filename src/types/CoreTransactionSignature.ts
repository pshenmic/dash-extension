import { CoreTransactionSignatureStatus } from './enums/CoreTransactionSignatureStatus'

// One output of a transaction a website built, as the extension decoded it.
export interface CoreTransactionRecipient {
  address: string | null
  amountDuffs: string
  // True when it pays back to an address of this wallet - change, usually.
  ours: boolean
}

// One input, matched against the wallet's own unspent outputs.
export interface CoreTransactionSource {
  txid: string
  vout: number
  address: string
  amountDuffs: string
}

/**
 * What the wallet reads out of the transaction itself, for the screen where the
 * user decides. Never what the website says about it: the amounts come from the
 * wallet's own unspent outputs and the outputs are decoded from the bytes that
 * will be signed.
 */
export interface CoreTransactionSummary {
  sources: CoreTransactionSource[]
  recipients: CoreTransactionRecipient[]
  // What the inputs hold, what the outputs pay, and the difference - the fee
  // the transaction leaves to the miner.
  spentDuffs: string
  sentDuffs: string
  feeDuffs: string
}

export interface CoreTransactionSignature {
  id: string
  // Website that asked.
  origin: string
  // The unsigned transaction, hex, exactly as the website handed it over.
  hex: string
  status: CoreTransactionSignatureStatus
  // Set once the user approves: the same transaction with this wallet's
  // signatures on its inputs. The website broadcasts it.
  signedHex: string | null
  txid: string | null
  error: string | null
}
