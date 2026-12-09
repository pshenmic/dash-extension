import type { RecoveredNoteWASM } from 'dash-platform-shielded'
import { ShieldedSpendKind } from '../types/ShieldedSpendKind'
import {
  SHIELDED_MAX_SPEND_NOTES,
  SHIELDED_MIN_ACTIONS,
  SHIELDED_PER_ACTION_PROCESSING_FEE_CREDITS,
  SHIELDED_PROOF_VERIFICATION_FEE_CREDITS,
  SHIELDED_STORAGE_BYTES_PER_ACTION,
  SHIELDED_STORAGE_CREDITS_PER_BYTE,
  SHIELDED_UNSHIELD_ADDRESS_STORAGE_BYTES,
  SHIELDED_WITHDRAWAL_DOCUMENT_STORAGE_BYTES,
  SHIELDED_ASSET_LOCK_FEE_CREDITS,
  TOKEN_TRANSITION_FEE_CREDITS
} from '../constants'

export const SHIELDED_SPEND_KINDS: ShieldedSpendKind[] = ['transfer', 'unshield', 'withdrawal']

export interface ShieldedNoteSelection {
  notes: RecoveredNoteWASM[]
  feeCredits: bigint
}

export interface ShieldedSpendEstimate {
  amountCredits: bigint
  feeCredits: bigint
  notesCount: number
}

// The fee consensus charges a spend of `notesCount` notes, mirroring Platform's
// compute_minimum_shielded_fee and its unshield / withdrawal variants. The builder
// charges the same amount, so notes reserved against it fund the spend exactly.
export const computeShieldedSpendFee = (kind: ShieldedSpendKind, notesCount: number): bigint => {
  // One action per spent note, padded to Orchard's minimum.
  const actions = BigInt(Math.max(notesCount, SHIELDED_MIN_ACTIONS))
  const perActionFee = SHIELDED_PER_ACTION_PROCESSING_FEE_CREDITS + SHIELDED_STORAGE_BYTES_PER_ACTION * SHIELDED_STORAGE_CREDITS_PER_BYTE
  const baseFee = SHIELDED_PROOF_VERIFICATION_FEE_CREDITS + actions * perActionFee

  if (kind === 'unshield') {
    return baseFee + SHIELDED_UNSHIELD_ADDRESS_STORAGE_BYTES * SHIELDED_STORAGE_CREDITS_PER_BYTE
  }
  if (kind === 'withdrawal') {
    return baseFee + SHIELDED_WITHDRAWAL_DOCUMENT_STORAGE_BYTES * SHIELDED_STORAGE_CREDITS_PER_BYTE
  }

  return baseFee
}

const sortByValueDesc = (notes: RecoveredNoteWASM[]): RecoveredNoteWASM[] => {
  return [...notes].sort((a, b) => (a.note.value < b.note.value ? 1 : -1))
}

// Selects the fewest notes (largest first) that cover `amountCredits` plus the fee
// for spending that many notes. Each added note raises the fee, so it is recomputed
// for every candidate set. Minimizing the note count keeps the Orchard bundle under
// Platform's state-transition size limit. Throws if the notes cannot cover the
// amount, or if even the minimal set exceeds the per-spend note cap.
export const selectShieldedNotes = (spendable: RecoveredNoteWASM[], amountCredits: bigint, kind: ShieldedSpendKind): ShieldedNoteSelection => {
  const sorted = sortByValueDesc(spendable)

  let total = 0n
  for (let count = 1; count <= sorted.length; count++) {
    total += sorted[count - 1].note.value
    const feeCredits = computeShieldedSpendFee(kind, count)

    if (total >= amountCredits + feeCredits) {
      if (count > SHIELDED_MAX_SPEND_NOTES) {
        throw new Error(`This spend requires ${count} notes, over the ${SHIELDED_MAX_SPEND_NOTES}-note limit per shielded transaction — consolidate notes first`)
      }

      return { notes: sorted.slice(0, count), feeCredits }
    }
  }

  throw new Error('Insufficient shielded balance for this amount plus fee')
}

// Notes covering `amount` out of a token pool, largest first. A token spend's fee is
// paid by the identity that signs it, never out of the token notes themselves, so
// nothing is reserved on top of the amount.
export const selectTokenNotes = (spendable: RecoveredNoteWASM[], amount: bigint): ShieldedNoteSelection => {
  const sorted = sortByValueDesc(spendable)

  let total = 0n
  for (let count = 1; count <= sorted.length; count++) {
    total += sorted[count - 1].note.value

    if (total >= amount) {
      if (count > SHIELDED_MAX_SPEND_NOTES) {
        throw new Error(`This spend requires ${count} notes, over the ${SHIELDED_MAX_SPEND_NOTES}-note limit per shielded transaction - consolidate notes first`)
      }

      return { notes: sorted.slice(0, count), feeCredits: 0n }
    }
  }

  throw new Error('Insufficient shielded token balance for this amount')
}

// What the signing identity pays in credits for a token action spending
// `notesCount` notes. The Orchard bundle is priced as any other - the proof plus
// storage per action - and the transition itself adds a flat weight on top; the
// per-action processing fee a credit spend pays does not apply. See
// TOKEN_TRANSITION_FEE_CREDITS for the measurements behind this.
export const computeShieldedTokenFee = (notesCount: number): bigint => {
  const actions = BigInt(Math.max(notesCount, SHIELDED_MIN_ACTIONS))

  return SHIELDED_PROOF_VERIFICATION_FEE_CREDITS +
    actions * SHIELDED_STORAGE_BYTES_PER_ACTION * SHIELDED_STORAGE_CREDITS_PER_BYTE +
    TOKEN_TRANSITION_FEE_CREDITS
}

// The largest amount one token spend can move, and how many notes it takes: the
// biggest notes up to the per-transaction cap. Nothing is reserved for the fee,
// which the identity pays in credits, so the whole of them is spendable.
export const maxShieldedTokenSpend = (spendable: RecoveredNoteWASM[]): ShieldedSpendEstimate => {
  const sorted = sortByValueDesc(spendable).slice(0, SHIELDED_MAX_SPEND_NOTES)
  const amount = sorted.reduce((total, note) => total + note.note.value, 0n)

  return { amountCredits: amount, feeCredits: computeShieldedTokenFee(sorted.length), notesCount: sorted.length }
}

// The largest amount a single spend can send: across every note count up to the
// cap, the value of the largest notes minus the fee for spending them. Zero, with
// no notes, when no set of notes covers its own fee.
export const maxShieldedSpend = (spendable: RecoveredNoteWASM[], kind: ShieldedSpendKind): ShieldedSpendEstimate => {
  return maxShieldedSpendForValues(spendable.map(note => note.note.value), kind)
}

// Same as maxShieldedSpend, from the values of the unspent notes alone.
export const maxShieldedSpendForValues = (values: bigint[], kind: ShieldedSpendKind): ShieldedSpendEstimate => {
  const sorted = [...values].sort((a, b) => (a < b ? 1 : -1))

  let best: ShieldedSpendEstimate = { amountCredits: 0n, feeCredits: computeShieldedSpendFee(kind, 0), notesCount: 0 }
  let total = 0n
  for (let count = 1; count <= Math.min(sorted.length, SHIELDED_MAX_SPEND_NOTES); count++) {
    total += sorted[count - 1]
    const feeCredits = computeShieldedSpendFee(kind, count)
    const amountCredits = total - feeCredits

    if (amountCredits > best.amountCredits) {
      best = { amountCredits, feeCredits, notesCount: count }
    }
  }

  return best
}

// What a deposit into the pool costs when an asset lock funds it. A shield
// spends no notes, so consensus prices it at Orchard's minimum action count -
// `max(spends, outputs + 1, 2)` - and the asset lock proof adds a flat
// surcharge on top. Deducted from the credits of the lock, since there is
// nothing else to take it from.
export const computeShieldedDepositFee = (): bigint => {
  return computeShieldedSpendFee('transfer', 0) + SHIELDED_ASSET_LOCK_FEE_CREDITS
}
