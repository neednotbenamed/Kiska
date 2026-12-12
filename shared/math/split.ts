import {
  assertPositivePaise,
  assertSafeInteger,
  MathValidationError,
} from './money'

export interface SplitShare {
  participantId: string
  amountPaise: number
  roundingDeltaPaise: 0 | 1
}

export type PriorRoundingCounts =
  | ReadonlyMap<string, number>
  | Readonly<Record<string, number>>

/** Deterministic code-point comparator for participant IDs across all runtimes. */
export function compareParticipantIds(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Validates that a payer ID is non-blank. */
export function assertValidPayerId(payerId: string): string {
  const trimmed = payerId.trim()
  if (trimmed.length === 0) {
    throw new MathValidationError('INVALID_PAYER', 'payerId cannot be blank')
  }
  return trimmed
}

function readPriorCount(
  counts: PriorRoundingCounts | undefined,
  participantId: string,
): number {
  if (!counts) return 0
  if (counts instanceof Map) {
    return counts.get(participantId) ?? 0
  }
  const record = counts as Readonly<Record<string, number>>
  return record[participantId] ?? 0
}

/** Validates a non-empty list of unique participant IDs. */
export function validateUniqueParticipantIds(
  participantIds: ReadonlyArray<string>,
  label = 'participantIds',
): string[] {
  if (participantIds.length === 0) {
    throw new MathValidationError(
      'INVALID_PARTICIPANTS',
      `${label} must contain at least one participant`,
    )
  }

  const seen = new Set<string>()
  const validated: string[] = []

  for (const id of participantIds) {
    const trimmed = id.trim()
    if (trimmed.length === 0) {
      throw new MathValidationError(
        'INVALID_PARTICIPANTS',
        `${label} cannot contain blank participant IDs`,
      )
    }
    if (seen.has(trimmed)) {
      throw new MathValidationError(
        'INVALID_PARTICIPANTS',
        `${label} contains duplicate participant ID: "${trimmed}"`,
      )
    }
    seen.add(trimmed)
    validated.push(trimmed)
  }

  return validated
}

/**
 * Splits an integer paise amount across participants deterministically:
 *  1. Fewest prior rounding paise in this bill (prevents multi-dish skew)
 *  2. Non-payers before payerId
 *  3. Lexicographic ascending participantId
 */
export function splitAmountPaise(
  totalPaise: number,
  participantIds: ReadonlyArray<string>,
  payerId: string,
  priorRoundingCounts?: PriorRoundingCounts,
): SplitShare[] {
  assertPositivePaise(totalPaise, 'totalPaise')
  const validPayerId = assertValidPayerId(payerId)
  const uniqueIds = validateUniqueParticipantIds(participantIds)

  const count = uniqueIds.length
  const base = Math.floor(totalPaise / count)
  const remainder = totalPaise % count

  const prioritized = [...uniqueIds].sort((a, b) => {
    const priorDiff =
      readPriorCount(priorRoundingCounts, a) -
      readPriorCount(priorRoundingCounts, b)
    if (priorDiff !== 0) return priorDiff

    const aIsPayer = a === validPayerId ? 1 : 0
    const bIsPayer = b === validPayerId ? 1 : 0
    if (aIsPayer !== bIsPayer) return aIsPayer - bIsPayer

    return compareParticipantIds(a, b)
  })

  const extraRecipients = new Set(prioritized.slice(0, remainder))
  let allocatedSum = 0

  const shares: SplitShare[] = uniqueIds.map((participantId) => {
    const roundingDeltaPaise: 0 | 1 = extraRecipients.has(participantId) ? 1 : 0
    const amountPaise = base + roundingDeltaPaise
    allocatedSum += amountPaise
    return { participantId, amountPaise, roundingDeltaPaise }
  })

  assertSafeInteger(allocatedSum, 'allocatedSum')
  if (allocatedSum !== totalPaise) {
    throw new MathValidationError(
      'INVALID_INVARIANT',
      `Split sum ${String(allocatedSum)} !== totalPaise ${String(totalPaise)}`,
    )
  }

  return shares
}
