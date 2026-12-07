import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const resolveFromRoot = createRequire(new URL('../../package.json', import.meta.url)).resolve
const { Input, Output, Script, Transaction } = await import(pathToFileURL(resolveFromRoot('dash-core-sdk')))

const maxDuffs = 21_000_000n * 100_000_000n
export const dustThreshold = 546n

export function readDuffs (value, label) {
  if (typeof value !== 'string' || !/^[1-9]\d{0,15}$/.test(value)) {
    throw new Error(`${label}: укажите целое положительное число duffs.`)
  }

  const amount = BigInt(value)
  if (amount > maxDuffs) throw new Error(`${label}: сумма превышает лимит DASH.`)
  return amount
}

export function testnetOutput (duffs, value, label) {
  const address = typeof value === 'string' ? value.trim() : ''
  const invalidAddress = `${label}: укажите P2PKH-адрес Dash testnet.`
  if (!/^[1-9A-HJ-NP-Za-km-z]{26,35}$/.test(address)) throw new Error(invalidAddress)
  try {
    const output = Output.createP2PKH(duffs, address)
    if (output.getAddress('testnet') === address) return output
  } catch {
    throw new Error(invalidAddress)
  }
  throw new Error(invalidAddress)
}

export function buildCoreTransaction ({ txid, vout, inputDuffs, recipient, change, amountDuffs, feeDuffs }) {
  if (typeof txid !== 'string' || !/^[a-fA-F0-9]{64}$/.test(txid)) throw new Error('Txid должен состоять из 64 шестнадцатеричных символов.')
  if (typeof vout !== 'string' || !/^\d{1,10}$/.test(vout) || Number(vout) >= 0xffffffff) {
    throw new Error('Укажите допустимый индекс выхода (vout).')
  }

  const inputAmount = readDuffs(inputDuffs, 'Сумма UTXO')
  const payment = readDuffs(amountDuffs, 'Сумма получателя')
  const fee = readDuffs(feeDuffs, 'Комиссия')
  const changeAmount = inputAmount - payment - fee
  if (payment <= dustThreshold) throw new Error('Сумма получателя должна превышать 546 duffs.')
  if (changeAmount < 0n) throw new Error('UTXO не покрывает сумму и комиссию.')
  if (changeAmount > 0n && changeAmount <= dustThreshold) throw new Error('Сдача должна быть нулевой или превышать 546 duffs.')

  const input = new Input(txid.toLowerCase(), Number(vout), Script.fromBytes(new Uint8Array()), 0xffffffff)
  const outputs = [testnetOutput(payment, recipient, 'Получатель')]
  if (changeAmount > 0n) outputs.push(testnetOutput(changeAmount, change, 'Сдача'))

  const transaction = new Transaction([input], outputs)
  return { hex: transaction.hex(), feeDuffs: fee.toString(), changeDuffs: changeAmount.toString() }
}
