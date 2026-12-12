import { v } from 'convex/values'
import {
  assertPositivePaise,
  assertSafeInteger,
  calculateItemizedBillPaise,
  splitAmountPaise,
} from '../shared/math'
import type { Id } from './_generated/dataModel'
import type { MutationCtx } from './_generated/server'
import { mutation } from './_generated/server'
import { domainError, requireSession, requireTripByCode } from './lib/guards'

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/

const itemizedLineValidator = v.object({
  name: v.string(),
  basePaise: v.number(),
  gstBps: v.number(),
  assignedParticipantIds: v.array(v.id('participants')),
})

const splitModeValidator = v.union(
  v.literal('equal'),
  v.literal('subset'),
  v.literal('itemized'),
)

function validateExpenseTitleAndDate(title: string, expenseDate: string): {
  cleanTitle: string
  cleanDate: string
} {
  const cleanTitle = title.trim().replace(/\s+/g, ' ')
  if (cleanTitle.length === 0) {
    throw domainError('INVALID_TITLE', 'Expense title cannot be empty')
  }
  if (cleanTitle.length > 120) {
    throw domainError(
      'INVALID_TITLE',
      'Expense title must be 120 characters or fewer',
    )
  }

  const cleanDate = expenseDate.trim()
  if (!DATE_REGEX.test(cleanDate)) {
    throw domainError(
      'INVALID_DATE',
      'expenseDate must follow YYYY-MM-DD format',
    )
  }

  return { cleanTitle, cleanDate }
}

async function computeAuthoritativeExpense(
  ctx: MutationCtx,
  tripId: Id<'trips'>,
  input: {
    title: string
    paidById: Id<'participants'>
    splitMode: 'equal' | 'subset' | 'itemized'
    expenseDate: string
    amountPaise?: number
    participantIds?: Id<'participants'>[]
    items?: Array<{
      name: string
      basePaise: number
      gstBps: number
      assignedParticipantIds: Id<'participants'>[]
    }>
    adjustmentPaise?: number
  },
  equalSnapshotFallback?: Id<'participants'>[],
) {
  const { cleanTitle, cleanDate } = validateExpenseTitleAndDate(
    input.title,
    input.expenseDate,
  )

  const participants = await ctx.db
    .query('participants')
    .withIndex('by_trip', (q) => q.eq('tripId', tripId))
    .collect()

  const validMemberIds = new Set(participants.map((p) => p._id))
  if (!validMemberIds.has(input.paidById)) {
    throw domainError(
      'INVALID_PAYER',
      'Selected payer does not belong to this trip',
    )
  }

  if (input.splitMode === 'equal' || input.splitMode === 'subset') {
    if (input.amountPaise === undefined) {
      throw domainError(
        'INVALID_AMOUNT',
        'amountPaise is required for equal and subset splits',
      )
    }
    assertPositivePaise(input.amountPaise, 'amountPaise')

    const snapshotIds: Id<'participants'>[] =
      input.splitMode === 'equal'
        ? (input.participantIds ??
            equalSnapshotFallback ??
            participants.map((p) => p._id))
        : (input.participantIds ?? [])

    if (snapshotIds.length === 0) {
      throw domainError(
        'INVALID_PARTICIPANTS',
        'At least one participant must be selected',
      )
    }
    for (const pid of snapshotIds) {
      if (!validMemberIds.has(pid)) {
        throw domainError(
          'INVALID_PARTICIPANTS',
          'All split participants must belong to this trip',
        )
      }
    }

    const shares = splitAmountPaise(
      input.amountPaise,
      snapshotIds,
      input.paidById,
    )

    return {
      title: cleanTitle,
      expenseDate: cleanDate,
      splitMode: input.splitMode,
      totalPaise: input.amountPaise,
      subtotalPaise: input.amountPaise,
      totalTaxPaise: 0,
      adjustmentPaise: 0,
      participantIds: snapshotIds,
      computedShares: shares.map((s) => ({
        participantId: s.participantId as Id<'participants'>,
        sharePaise: s.amountPaise,
        roundingDeltaPaise: s.roundingDeltaPaise,
      })),
      computedItems: [] as Array<{
        name: string
        basePaise: number
        gstBps: number
        taxPaise: number
        totalPaise: number
        assignedParticipantIds: Id<'participants'>[]
      }>,
    }
  }

  const rawItems = input.items ?? []
  if (rawItems.length === 0) {
    throw domainError(
      'INVALID_ITEMS',
      'Itemized expense must contain at least one line item',
    )
  }

  const extraChargePaise = input.adjustmentPaise ?? 0
  assertSafeInteger(extraChargePaise, 'adjustmentPaise')

  for (const item of rawItems) {
    for (const pid of item.assignedParticipantIds) {
      if (!validMemberIds.has(pid)) {
        throw domainError(
          'INVALID_PARTICIPANTS',
          `Item "${item.name}" assigns a participant not in this trip`,
        )
      }
    }
  }

  const bill = calculateItemizedBillPaise({
    payerId: input.paidById,
    items: rawItems.map((item, idx) => ({
      id: `item-${String(idx)}`,
      name: item.name.trim(),
      basePaise: item.basePaise,
      gstBps: item.gstBps,
      participantIds: item.assignedParticipantIds,
    })),
    extraChargePaise,
  })

  const participantSet = new Set<Id<'participants'>>()
  for (const item of rawItems) {
    for (const pid of item.assignedParticipantIds) {
      participantSet.add(pid)
    }
  }

  return {
    title: cleanTitle,
    expenseDate: cleanDate,
    splitMode: 'itemized' as const,
    totalPaise: bill.grandTotalPaise,
    subtotalPaise: bill.subtotalPaise,
    totalTaxPaise: bill.totalTaxPaise,
    adjustmentPaise: bill.adjustmentPaise,
    participantIds: Array.from(participantSet),
    computedShares: bill.shares.map((s) => ({
      participantId: s.participantId as Id<'participants'>,
      sharePaise: s.amountPaise,
      roundingDeltaPaise: 0,
    })),
    computedItems: bill.items.map((item, idx) => ({
      name: item.name,
      basePaise: item.basePaise,
      gstBps: item.gstBps,
      taxPaise: item.taxPaise,
      totalPaise: item.totalPaise,
      assignedParticipantIds: rawItems[idx]!.assignedParticipantIds,
    })),
  }
}

async function insertComputedExpenseItems(
  ctx: MutationCtx,
  expenseId: Id<'expenses'>,
  tripId: Id<'trips'>,
  items: Array<{
    name: string
    basePaise: number
    gstBps: number
    taxPaise: number
    totalPaise: number
    assignedParticipantIds: Id<'participants'>[]
  }>,
): Promise<void> {
  await Promise.all(
    items.map((item) =>
      ctx.db.insert('expenseItems', {
        expenseId,
        tripId,
        name: item.name,
        basePaise: item.basePaise,
        gstBps: item.gstBps,
        taxPaise: item.taxPaise,
        totalPaise: item.totalPaise,
        assignedParticipantIds: item.assignedParticipantIds,
      }),
    ),
  )
}

export const createExpense = mutation({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    title: v.string(),
    paidById: v.id('participants'),
    splitMode: splitModeValidator,
    expenseDate: v.string(),
    amountPaise: v.optional(v.number()),
    participantIds: v.optional(v.array(v.id('participants'))),
    items: v.optional(v.array(itemizedLineValidator)),
    adjustmentPaise: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    const { participant: actor } = await requireSession(
      ctx,
      args.sessionToken,
      trip._id,
    )

    const computed = await computeAuthoritativeExpense(ctx, trip._id, args)
    const now = Date.now()

    const expenseId = await ctx.db.insert('expenses', {
      tripId: trip._id,
      title: computed.title,
      paidById: args.paidById,
      createdById: actor._id,
      splitMode: computed.splitMode,
      totalPaise: computed.totalPaise,
      subtotalPaise: computed.subtotalPaise,
      totalTaxPaise: computed.totalTaxPaise,
      adjustmentPaise: computed.adjustmentPaise,
      participantIds: computed.participantIds,
      computedShares: computed.computedShares,
      expenseDate: computed.expenseDate,
      createdAt: now,
      updatedAt: now,
    })

    await insertComputedExpenseItems(
      ctx,
      expenseId,
      trip._id,
      computed.computedItems,
    )

    return {
      expenseId,
      totalPaise: computed.totalPaise,
    }
  },
})

export const updateExpense = mutation({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    expenseId: v.id('expenses'),
    title: v.string(),
    paidById: v.id('participants'),
    splitMode: splitModeValidator,
    expenseDate: v.string(),
    amountPaise: v.optional(v.number()),
    participantIds: v.optional(v.array(v.id('participants'))),
    items: v.optional(v.array(itemizedLineValidator)),
    adjustmentPaise: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    await requireSession(ctx, args.sessionToken, trip._id)

    const existing = await ctx.db.get(args.expenseId)
    if (!existing || existing.tripId !== trip._id) {
      throw domainError(
        'EXPENSE_NOT_FOUND',
        'Expense does not belong to this trip',
      )
    }

    const equalFallback =
      existing.splitMode === 'equal' ? existing.participantIds : undefined
    const computed = await computeAuthoritativeExpense(
      ctx,
      trip._id,
      args,
      equalFallback,
    )

    const oldItems = await ctx.db
      .query('expenseItems')
      .withIndex('by_expense', (q) => q.eq('expenseId', existing._id))
      .collect()
    await Promise.all(oldItems.map((item) => ctx.db.delete(item._id)))

    await ctx.db.patch(existing._id, {
      title: computed.title,
      paidById: args.paidById,
      splitMode: computed.splitMode,
      totalPaise: computed.totalPaise,
      subtotalPaise: computed.subtotalPaise,
      totalTaxPaise: computed.totalTaxPaise,
      adjustmentPaise: computed.adjustmentPaise,
      participantIds: computed.participantIds,
      computedShares: computed.computedShares,
      expenseDate: computed.expenseDate,
      updatedAt: Date.now(),
    })

    await insertComputedExpenseItems(
      ctx,
      existing._id,
      trip._id,
      computed.computedItems,
    )

    return {
      expenseId: existing._id,
      totalPaise: computed.totalPaise,
    }
  },
})

export const deleteExpense = mutation({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    expenseId: v.id('expenses'),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    await requireSession(ctx, args.sessionToken, trip._id)

    const existing = await ctx.db.get(args.expenseId)
    if (!existing || existing.tripId !== trip._id) {
      throw domainError(
        'EXPENSE_NOT_FOUND',
        'Expense does not belong to this trip',
      )
    }

    const childItems = await ctx.db
      .query('expenseItems')
      .withIndex('by_expense', (q) => q.eq('expenseId', existing._id))
      .collect()
    await Promise.all(childItems.map((item) => ctx.db.delete(item._id)))
    await ctx.db.delete(existing._id)

    return { deletedId: existing._id }
  },
})
