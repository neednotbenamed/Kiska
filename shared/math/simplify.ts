import { assertSafeInteger, MathValidationError } from './money'
import { compareParticipantIds, validateUniqueParticipantIds } from './split'

export interface NetBalanceInput {
  participantId: string
  netPaise: number
}

export interface SimplifiedTransfer {
  fromParticipantId: string
  toParticipantId: string
  amountPaise: number
}

interface PartyBucket {
  participantId: string
  amountPaise: number
}

function compareBucketsDesc(a: PartyBucket, b: PartyBucket): number {
  if (a.amountPaise !== b.amountPaise) {
    return b.amountPaise - a.amountPaise
  }
  return compareParticipantIds(a.participantId, b.participantId)
}

/**
 * Computes a minimum-transfer settlement plan in two deterministic passes:
 *  Pass 1: Exact opposing-pair cancellation (debt === credit in 1 transfer)
 *  Pass 2: Sorted greedy two-pointer matching over remaining debtors/creditors
 *
 * Guarantees zero pass-through middlemen (senders always have net < 0 and
 * receivers always have net > 0).
 */
export function simplifyDebts(
  balances: ReadonlyArray<NetBalanceInput>,
): SimplifiedTransfer[] {
  if (balances.length === 0) {
    return []
  }

  validateUniqueParticipantIds(
    balances.map((b) => b.participantId),
    'balances',
  )

  let netSum = 0
  const debtors: PartyBucket[] = []
  const creditors: PartyBucket[] = []

  for (const entry of balances) {
    assertSafeInteger(entry.netPaise, `netPaise(${entry.participantId})`)
    netSum += entry.netPaise
    if (entry.netPaise < 0) {
      debtors.push({
        participantId: entry.participantId,
        amountPaise: -entry.netPaise,
      })
    } else if (entry.netPaise > 0) {
      creditors.push({
        participantId: entry.participantId,
        amountPaise: entry.netPaise,
      })
    }
  }

  if (netSum !== 0) {
    throw new MathValidationError(
      'INVALID_INVARIANT',
      `Cannot simplify unbalanced ledger: sum(netPaise) = ${String(netSum)}`,
    )
  }

  debtors.sort(compareBucketsDesc)
  creditors.sort(compareBucketsDesc)

  const transfers: SimplifiedTransfer[] = []
  const settledDebtors = new Set<string>()
  const settledCreditors = new Set<string>()

  // Pass 1: exact opposing-pair cancellation
  for (const debtor of debtors) {
    const match = creditors.find(
      (creditor) =>
        !settledCreditors.has(creditor.participantId) &&
        creditor.amountPaise === debtor.amountPaise,
    )
    if (match) {
      transfers.push({
        fromParticipantId: debtor.participantId,
        toParticipantId: match.participantId,
        amountPaise: debtor.amountPaise,
      })
      settledDebtors.add(debtor.participantId)
      settledCreditors.add(match.participantId)
    }
  }

  // Pass 2: sorted greedy two-pointer matching
  const remainingDebtors = debtors.filter(
    (d) => !settledDebtors.has(d.participantId),
  )
  const remainingCreditors = creditors.filter(
    (c) => !settledCreditors.has(c.participantId),
  )

  let dIndex = 0
  let cIndex = 0

  while (
    dIndex < remainingDebtors.length &&
    cIndex < remainingCreditors.length
  ) {
    const debtor = remainingDebtors[dIndex]
    const creditor = remainingCreditors[cIndex]
    if (!debtor || !creditor) break

    const transferPaise = Math.min(debtor.amountPaise, creditor.amountPaise)

    transfers.push({
      fromParticipantId: debtor.participantId,
      toParticipantId: creditor.participantId,
      amountPaise: transferPaise,
    })

    debtor.amountPaise -= transferPaise
    creditor.amountPaise -= transferPaise

    if (debtor.amountPaise === 0) dIndex += 1
    if (creditor.amountPaise === 0) cIndex += 1
  }

  return transfers
}

export interface SettlementProgressSummary {
  settledPaise: number
  remainingPaise: number
  yourRemainingPaise: number
  otherRemainingPaise: number
  totalPoolPaise: number
  settledPercent: number
  yourOwedPercent: number
  otherUnsettledPercent: number
}

/**
 * Computes proportional settlement completion across recorded repayments and
 * remaining simplified transfers, preserving integer-paisa accuracy.
 */
export function computeSettlementProgress(
  transfers: ReadonlyArray<SimplifiedTransfer>,
  settlements: ReadonlyArray<{ amountPaise: number }>,
  currentParticipantId?: string,
): SettlementProgressSummary {
  let settledPaise = 0
  for (const s of settlements) {
    assertSafeInteger(s.amountPaise, 'settlement.amountPaise')
    if (s.amountPaise > 0) {
      settledPaise += s.amountPaise
    }
  }

  let remainingPaise = 0
  let yourRemainingPaise = 0
  for (const t of transfers) {
    assertSafeInteger(t.amountPaise, 'transfer.amountPaise')
    if (t.amountPaise > 0) {
      remainingPaise += t.amountPaise
      if (
        currentParticipantId &&
        t.fromParticipantId === currentParticipantId
      ) {
        yourRemainingPaise += t.amountPaise
      }
    }
  }

  const otherRemainingPaise = Math.max(0, remainingPaise - yourRemainingPaise)
  const totalPoolPaise = settledPaise + remainingPaise

  if (totalPoolPaise === 0) {
    return {
      settledPaise: 0,
      remainingPaise: 0,
      yourRemainingPaise: 0,
      otherRemainingPaise: 0,
      totalPoolPaise: 0,
      settledPercent: 0,
      yourOwedPercent: 0,
      otherUnsettledPercent: 0,
    }
  }

  const settledPercent = Math.min(100, (settledPaise / totalPoolPaise) * 100)
  const yourOwedPercent = Math.min(
    Math.max(0, 100 - settledPercent),
    (yourRemainingPaise / totalPoolPaise) * 100,
  )
  const otherUnsettledPercent = Math.max(
    0,
    100 - settledPercent - yourOwedPercent,
  )

  return {
    settledPaise,
    remainingPaise,
    yourRemainingPaise,
    otherRemainingPaise,
    totalPoolPaise,
    settledPercent,
    yourOwedPercent,
    otherUnsettledPercent,
  }
}
