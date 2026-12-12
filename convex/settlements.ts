import { v } from 'convex/values'
import { assertPositivePaise } from '../shared/math'
import { mutation } from './_generated/server'
import { domainError, requireSession, requireTripByCode } from './lib/guards'
import { loadTripLedgerData } from './lib/workspace'

export const recordSettlement = mutation({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    fromParticipantId: v.id('participants'),
    toParticipantId: v.id('participants'),
    amountPaise: v.number(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    const { participant: actor } = await requireSession(
      ctx,
      args.sessionToken,
      trip._id,
    )

    if (args.fromParticipantId === args.toParticipantId) {
      throw domainError(
        'INVALID_SETTLEMENT',
        'Sender and receiver cannot be the same participant',
      )
    }

    assertPositivePaise(args.amountPaise, 'amountPaise')

    const ledger = await loadTripLedgerData(ctx, trip)
    const balanceById = new Map(
      ledger.dashboard.balances.map((b) => [b.participantId, b]),
    )

    const senderBalance = balanceById.get(args.fromParticipantId)
    const receiverBalance = balanceById.get(args.toParticipantId)
    if (!senderBalance || !receiverBalance) {
      throw domainError(
        'PARTICIPANT_NOT_FOUND',
        'Both settlement participants must belong to this trip',
      )
    }

    if (senderBalance.netPaise >= 0) {
      throw domainError(
        'INVALID_SETTLEMENT',
        'Sender does not currently owe anything in this trip',
      )
    }
    if (receiverBalance.netPaise <= 0) {
      throw domainError(
        'INVALID_SETTLEMENT',
        'Receiver is not currently owed anything in this trip',
      )
    }

    const maxAllowedPaise = Math.min(
      -senderBalance.netPaise,
      receiverBalance.netPaise,
    )
    if (args.amountPaise > maxAllowedPaise) {
      throw domainError(
        'OVERPAYMENT',
        `Settlement exceeds maximum settleable amount (${String(maxAllowedPaise)} paise)`,
      )
    }

    const cleanNote = args.note?.trim().slice(0, 120)
    const settlementId = await ctx.db.insert('settlements', {
      tripId: trip._id,
      fromParticipantId: args.fromParticipantId,
      toParticipantId: args.toParticipantId,
      amountPaise: args.amountPaise,
      note: cleanNote && cleanNote.length > 0 ? cleanNote : undefined,
      createdById: actor._id,
      paidAt: Date.now(),
    })

    return { settlementId }
  },
})

export const deleteSettlement = mutation({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    settlementId: v.id('settlements'),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    await requireSession(ctx, args.sessionToken, trip._id)

    const existing = await ctx.db.get(args.settlementId)
    if (!existing || existing.tripId !== trip._id) {
      throw domainError(
        'SETTLEMENT_NOT_FOUND',
        'Settlement does not belong to this trip',
      )
    }

    await ctx.db.delete(existing._id)
    return { deletedId: existing._id }
  },
})
