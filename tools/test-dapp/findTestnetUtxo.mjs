import { dustThreshold, readDuffs, testnetOutput } from './buildCoreTransaction.mjs'

const explorer = 'https://testnet.dashscan.pshenmic.dev/addresses/utxo'

export async function findTestnetUtxo ({ addresses, amountDuffs, feeDuffs }, fetchOutputs = fetch) {
  if (!Array.isArray(addresses) || addresses.length === 0) {
    throw new Error('Connect a testnet wallet and share at least one L1 sending address.')
  }

  const sendAddresses = [...new Set(addresses)]
  for (const address of sendAddresses) testnetOutput(1n, address, 'Shared sending address')

  const target = readDuffs(amountDuffs, 'Recipient amount') + readDuffs(feeDuffs, 'Fee')
  let match

  for (let offset = 0; offset < sendAddresses.length; offset += 20) {
    const batch = new Set(sendAddresses.slice(offset, offset + 20))
    const url = new URL(explorer)
    url.searchParams.set('addresses', [...batch].join(','))
    const response = await fetchOutputs(url, { signal: AbortSignal.timeout(8000), redirect: 'error' }).catch(() => null)
    if (response == null || !response.ok) throw new Error('Could not load UTXOs from Testnet Dashscan. Try again.')

    const outputs = await response.json()
    if (!Array.isArray(outputs)) throw new Error('Testnet Dashscan returned an unexpected response.')
    for (const { prevTxHash, vOutIndex, amount, address } of outputs) {
      if (!batch.has(address) || typeof prevTxHash !== 'string' || !/^[\da-f]{64}$/i.test(prevTxHash)) continue
      if (!/^\d{1,10}$/.test(String(vOutIndex)) || Number(vOutIndex) >= 0xffffffff) continue
      if ((typeof amount !== 'string' && !Number.isSafeInteger(amount)) || !/^[1-9]\d{0,15}$/.test(String(amount))) continue

      const value = BigInt(amount)
      const change = value - target
      if (change < 0n || (change > 0n && change <= dustThreshold)) continue
      if (match == null || value < BigInt(match.inputDuffs)) {
        match = { txid: prevTxHash, vout: String(vOutIndex), inputDuffs: String(amount), address }
      }
    }
  }

  if (match == null) throw new Error('No single confirmed UTXO on the shared addresses covers the amount and fee. Reduce the amount or fund one of the addresses on testnet.')
  return match
}
