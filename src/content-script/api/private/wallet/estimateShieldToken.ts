import { DashPlatformSDK } from 'dash-platform-sdk'
import { EventData } from '../../../../types/EventData'
import { APIHandler } from '../../APIHandler'
import { computeShieldedTokenFee } from '../../../../utils'
import { EstimateShieldTokenPayload } from '../../../../types/messages/payloads/EstimateShieldTokenPayload'
import { EstimateShieldTokenResponse } from '../../../../types/messages/response/EstimateShieldTokenResponse'

// What shielding a token will cost the identity that signs, before it is built.
//
// A shield spends no notes, so its Orchard bundle is the minimum Platform pads
// every bundle to, and the fee does not depend on the identity or the amount:
// it is the same model a transfer is priced with, at zero notes. Measured on
// testnet, a shield cost 119 812 840 credits against 120 051 200 here.
export class EstimateShieldTokenHandler implements APIHandler {
  sdk: DashPlatformSDK

  constructor (sdk: DashPlatformSDK) {
    this.sdk = sdk
  }

  async handle (event: EventData): Promise<EstimateShieldTokenResponse> {
    const payload: EstimateShieldTokenPayload = event.payload

    return {
      tokenId: payload.tokenId,
      feeCredits: computeShieldedTokenFee(0).toString()
    }
  }

  validatePayload (payload: EstimateShieldTokenPayload): string | null {
    if (!this.sdk.utils.validateIdentifier(payload?.tokenId)) {
      return 'Could not decode token identifier'
    }

    return null
  }
}
