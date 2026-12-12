import {
  calculateItemizedBillPaise,
  type ItemizedLineInput,
} from './itemized'
import { assertPositivePaise, MathValidationError } from './money'
import { splitAmountPaise, validateUniqueParticipantIds } from './split'

export interface BalanceParticipantInput {
  id: string
  name?: string
}

export type BalanceExpenseInput =
  | {
      id: string
      title: string
      splitType: 'equal'
      payerId: string
      totalPaise: number
      participantIds?: ReadonlyArray<string>
    }
  | {
      id: string
      title: string
      splitType: 'subset'
      payerId: string
      totalPaise: number
      participantIds: ReadonlyArray<string>
    }
  | {
      id: string
      title: string
      splitType: 'itemized'
      payerId: string
      items: ReadonlyArray<ItemizedLineInput>
      extraChargePaise?: number
    }

export interface BalanceSettlementInput {
  id?: string
  fromParticipantId: string
  toParticipantId: string
  amountPaise: number
}

export interface ParticipantItemAuditEntry {
  name: string
  basePaise: number
  gstBps: number
  taxPaise: number
  itemTotalPaise: number
  sharePaise: number
}

export interface ParticipantBillAuditEntry {
  expenseId: string
  title: string
  splitType: 'equal' | 'subset' | 'itemized'
  expenseTotalPaise: number
  paidPaise: number
  sharePaise: number
  netImpactPaise: number
  items?: ReadonlyArray<ParticipantItemAuditEntry>
  adjustmentSharePaise?: number
}

export interface ParticipantBalance {
  participantId: string
  paidPaise: number
  actualSharePaise: number
  settlementsSentPaise: number
  settlementsReceivedPaise: number
  netPaise: number
  breakdown: ReadonlyArray<ParticipantBillAuditEntry>
}

export interface TripBalancesResult {
  totalTripSpendPaise: number
  balances: ReadonlyArray<ParticipantBalance>
}

interface MutableParticipantState {
  participantId: string
  paidPaise: number
  actualSharePaise: number
  settlementsSentPaise: number
  settlementsReceivedPaise: number
  breakdown: ParticipantBillAuditEntry[]
}

function assertKnownParticipant(
  stateMap: ReadonlyMap<string, MutableParticipantState>,
  participantId: string,
  context: string,
): MutableParticipantState {
  const state = stateMap.get(participantId)
  if (!state) {
    throw new MathValidationError(
      'INVALID_PARTICIPANTS',
      `Unknown participant "${participantId}" in ${context}`,
    )
  }
  return state
}

/**
 * Computes exact paise-level trip spend, paid/share totals, settlement credits,
 * net balances, and per-bill audit entries. Enforces sum(netPaise) === 0.
 */
export function computeTripBalances(
  participants: ReadonlyArray<BalanceParticipantInput>,
  expenses: ReadonlyArray<BalanceExpenseInput>,
  settlements: ReadonlyArray<BalanceSettlementInput> = [],
): TripBalancesResult {
  const participantIds =
    participants.length === 0
      ? []
      : validateUniqueParticipantIds(
          participants.map((p) => p.id),
          'participants',
        )

  const states: MutableParticipantState[] = []
  const stateMap = new Map<string, MutableParticipantState>()
  for (const participantId of participantIds) {
    const state: MutableParticipantState = {
      participantId,
      paidPaise: 0,
      actualSharePaise: 0,
      settlementsSentPaise: 0,
      settlementsReceivedPaise: 0,
      breakdown: [],
    }
    states.push(state)
    stateMap.set(participantId, state)
  }

  let totalTripSpendPaise = 0

  for (const expense of expenses) {
    const payerState = assertKnownParticipant(
      stateMap,
      expense.payerId,
      `expense "${expense.id}" payerId`,
    )

    if (expense.splitType === 'equal' || expense.splitType === 'subset') {
      const targetIds =
        expense.splitType === 'equal'
          ? (expense.participantIds ?? participantIds)
          : expense.participantIds

      for (const targetId of targetIds) {
        assertKnownParticipant(
          stateMap,
          targetId,
          `expense "${expense.id}" participantIds`,
        )
      }

      const shares = splitAmountPaise(
        expense.totalPaise,
        targetIds,
        expense.payerId,
      )
      const shareMap = new Map(
        shares.map((s) => [s.participantId, s.amountPaise]),
      )

      totalTripSpendPaise += expense.totalPaise
      payerState.paidPaise += expense.totalPaise

      for (const state of states) {
        const paidPaise =
          state.participantId === expense.payerId ? expense.totalPaise : 0
        const sharePaise = shareMap.get(state.participantId) ?? 0
        if (paidPaise === 0 && sharePaise === 0) continue

        state.actualSharePaise += sharePaise
        state.breakdown.push({
          expenseId: expense.id,
          title: expense.title,
          splitType: expense.splitType,
          expenseTotalPaise: expense.totalPaise,
          paidPaise,
          sharePaise,
          netImpactPaise: paidPaise - sharePaise,
        })
      }
      continue
    }

    for (const item of expense.items) {
      for (const dinerId of item.participantIds) {
        assertKnownParticipant(
          stateMap,
          dinerId,
          `expense "${expense.id}" item "${item.name}"`,
        )
      }
    }

    const bill = calculateItemizedBillPaise({
      payerId: expense.payerId,
      items: expense.items,
      extraChargePaise: expense.extraChargePaise,
    })

    const shareMap = new Map(bill.shares.map((s) => [s.participantId, s]))

    totalTripSpendPaise += bill.grandTotalPaise
    payerState.paidPaise += bill.grandTotalPaise

    for (const state of states) {
      const paidPaise =
        state.participantId === expense.payerId ? bill.grandTotalPaise : 0
      const participantShare = shareMap.get(state.participantId)
      const sharePaise = participantShare?.amountPaise ?? 0
      if (paidPaise === 0 && sharePaise === 0) continue

      const itemBreakdown: ParticipantItemAuditEntry[] = []
      for (const item of bill.items) {
        const shareOnItem = item.shares.find(
          (s) => s.participantId === state.participantId,
        )
        if (!shareOnItem) continue
        itemBreakdown.push({
          name: item.name,
          basePaise: item.basePaise,
          gstBps: item.gstBps,
          taxPaise: item.taxPaise,
          itemTotalPaise: item.totalPaise,
          sharePaise: shareOnItem.amountPaise,
        })
      }

      state.actualSharePaise += sharePaise
      state.breakdown.push({
        expenseId: expense.id,
        title: expense.title,
        splitType: 'itemized',
        expenseTotalPaise: bill.grandTotalPaise,
        paidPaise,
        sharePaise,
        netImpactPaise: paidPaise - sharePaise,
        items: itemBreakdown,
        adjustmentSharePaise: participantShare?.adjustmentSharePaise ?? 0,
      })
    }
  }

  for (const [i, settlement] of settlements.entries()) {
    assertPositivePaise(
      settlement.amountPaise,
      `settlement[${String(i)}].amountPaise`,
    )

    if (settlement.fromParticipantId === settlement.toParticipantId) {
      throw new MathValidationError(
        'INVALID_PARTICIPANTS',
        `Settlement cannot have identical sender and receiver: "${settlement.fromParticipantId}"`,
      )
    }

    const fromState = assertKnownParticipant(
      stateMap,
      settlement.fromParticipantId,
      `settlement[${String(i)}].fromParticipantId`,
    )
    const toState = assertKnownParticipant(
      stateMap,
      settlement.toParticipantId,
      `settlement[${String(i)}].toParticipantId`,
    )

    fromState.settlementsSentPaise += settlement.amountPaise
    toState.settlementsReceivedPaise += settlement.amountPaise
  }

  let netSum = 0
  const balances: ParticipantBalance[] = states.map((state) => {
    const netPaise =
      state.paidPaise -
      state.actualSharePaise +
      state.settlementsSentPaise -
      state.settlementsReceivedPaise
    netSum += netPaise
    return {
      participantId: state.participantId,
      paidPaise: state.paidPaise,
      actualSharePaise: state.actualSharePaise,
      settlementsSentPaise: state.settlementsSentPaise,
      settlementsReceivedPaise: state.settlementsReceivedPaise,
      netPaise,
      breakdown: state.breakdown,
    }
  })

  if (netSum !== 0) {
    throw new MathValidationError(
      'INVALID_INVARIANT',
      `Global net balance invariant violated: sum(netPaise) = ${String(netSum)}`,
    )
  }

  return {
    totalTripSpendPaise,
    balances,
  }
}
