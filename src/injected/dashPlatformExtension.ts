// This file injects on webpages by extension
import { ExtensionSigner } from './ExtensionSigner'
import { PublicAPIClient } from '../types/PublicAPIClient'
import { requestTransfer, TransferParams } from './requestTransfer'
import { TransferResult } from '../types/TransferResult'

declare global {
  interface Window {
    dashPlatformExtension: {
      signer: ExtensionSigner
      requestTransfer: (params: TransferParams) => Promise<TransferResult>
    }
  }
}

// initialize messaging layer
const publicAPIClient = new PublicAPIClient()

// The only thing the extension puts on a page. It must stay free of the SDK:
// pshenmic-dpp allocates a shared WebAssembly.Memory at import time, which
// needs crossOriginIsolated, and a third-party page never has it.
const extensionSigner = new ExtensionSigner(publicAPIClient)

window.dashPlatformExtension = {
  signer: extensionSigner,
  requestTransfer: async (params: TransferParams) => await requestTransfer(publicAPIClient, params)
}

console.log('Dash Platform Extension messaging bridge initialized')
