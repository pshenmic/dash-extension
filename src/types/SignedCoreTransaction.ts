export interface SignedCoreTransaction {
  // The transaction with this wallet's signatures on its inputs, hex, ready to
  // be broadcast by whoever asked for it.
  signedHex: string
  // Its id on the network, once it is sent.
  txid: string
}
