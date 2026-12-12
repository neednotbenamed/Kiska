import {
  computeTripBalances,
  simplifyDebts,
  type BalanceExpenseInput,
  type BalanceParticipantInput,
  type BalanceSettlementInput,
  type ParticipantBalance,
  type SimplifiedTransfer,
} from '../../shared/math'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { sanitizeParticipant, type SanitizedParticipant } from './guards'

export interface ExpenseWithItems extends Doc<'expenses'> {
  items: Doc<'expenseItems'>[]
}

export interface TripDashboardSnapshot {
  totalTripSpendPaise: number
  balances: ReadonlyArray<ParticipantBalance>
  simplifiedTransfers: ReadonlyArray<SimplifiedTransfer>
}

export interface LoadedTripLedger {
  participants: Doc<'participants'>[]
  sanitizedParticipants: SanitizedParticipant[]
  expensesWithItems: ExpenseWithItems[]
  settlements: Doc<'settlements'>[]
  dashboard: TripDashboardSnapshot
}

/**
 * Loads all room records using indexed queries and computes authoritative
 * integer-paisa balances and minimum-transfer settlement paths via shared/math.
 */
export async function loadTripLedgerData(
  ctx: QueryCtx | MutationCtx,
  trip: Doc<'trips'>,
): Promise<LoadedTripLedger> {
  const [participants, expenses, allItems, settlements] = await Promise.all([
    ctx.db
      .query('participants')
      .withIndex('by_trip', (q) => q.eq('tripId', trip._id))
      .collect(),
    ctx.db
      .query('expenses')
      .withIndex('by_trip', (q) => q.eq('tripId', trip._id))
      .collect(),
    ctx.db
      .query('expenseItems')
      .withIndex('by_trip', (q) => q.eq('tripId', trip._id))
      .collect(),
    ctx.db
      .query('settlements')
      .withIndex('by_trip', (q) => q.eq('tripId', trip._id))
      .collect(),
  ])

  participants.sort((a, b) => a.createdAt - b.createdAt)
  expenses.sort((a, b) => b.createdAt - a.createdAt)
  settlements.sort((a, b) => b.paidAt - a.paidAt)

  const itemsByExpense = new Map<Id<'expenses'>, Doc<'expenseItems'>[]>()
  for (const item of allItems) {
    const existing = itemsByExpense.get(item.expenseId)
    if (existing) {
      existing.push(item)
    } else {
      itemsByExpense.set(item.expenseId, [item])
    }
  }

  const expensesWithItems: ExpenseWithItems[] = expenses.map((expense) => ({
    ...expense,
    items: itemsByExpense.get(expense._id) ?? [],
  }))

  const mathParticipants: BalanceParticipantInput[] = participants.map((p) => ({
    id: p._id,
    name: p.name,
  }))

  const mathExpenses: BalanceExpenseInput[] = expensesWithItems.map((exp) => {
    if (exp.splitMode === 'equal') {
      return {
        id: exp._id,
        title: exp.title,
        splitType: 'equal',
        payerId: exp.paidById,
        totalPaise: exp.totalPaise,
        participantIds: exp.participantIds,
      }
    }
    if (exp.splitMode === 'subset') {
      return {
        id: exp._id,
        title: exp.title,
        splitType: 'subset',
        payerId: exp.paidById,
        totalPaise: exp.totalPaise,
        participantIds: exp.participantIds,
      }
    }
    return {
      id: exp._id,
      title: exp.title,
      splitType: 'itemized',
      payerId: exp.paidById,
      items: exp.items.map((item) => ({
        id: item._id,
        name: item.name,
        basePaise: item.basePaise,
        gstBps: item.gstBps,
        participantIds: item.assignedParticipantIds,
      })),
      extraChargePaise: exp.adjustmentPaise,
    }
  })

  const mathSettlements: BalanceSettlementInput[] = settlements.map((s) => ({
    id: s._id,
    fromParticipantId: s.fromParticipantId,
    toParticipantId: s.toParticipantId,
    amountPaise: s.amountPaise,
  }))

  const computed = computeTripBalances(
    mathParticipants,
    mathExpenses,
    mathSettlements,
  )
  const simplifiedTransfers = simplifyDebts(computed.balances)

  return {
    participants,
    sanitizedParticipants: participants.map(sanitizeParticipant),
    expensesWithItems,
    settlements,
    dashboard: {
      totalTripSpendPaise: computed.totalTripSpendPaise,
      balances: computed.balances,
      simplifiedTransfers,
    },
  }
}
