import { v } from 'convex/values'
import { internal } from './_generated/api'
import { action, internalMutation, mutation } from './_generated/server'
import { hashPin } from './lib/crypto'
import {
  createSessionForParticipant,
  domainError,
  normalizeName,
  pickAvatarColor,
  requireSession,
  requireTripByCode,
  resolveUpiFields,
  revokeParticipantSessions,
  sanitizeParticipant,
  verifyParticipantPinWithLockout,
  type SanitizedParticipant,
} from './lib/guards'

export const joinOrClaimParticipant = mutation({
  args: {
    code: v.string(),
    name: v.string(),
    pin: v.string(),
    upiHandle: v.optional(v.string()),
    upiId: v.optional(v.string()),
    upiNumber: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    const { name, nameLower } = normalizeName(args.name)
    const { hashHex, saltHex } = await hashPin(args.pin)

    const hasExplicitUpi =
      args.upiHandle !== undefined ||
      args.upiId !== undefined ||
      args.upiNumber !== undefined
    const upi = resolveUpiFields({
      upiHandle: args.upiHandle,
      upiId: args.upiId,
      upiNumber: args.upiNumber,
    })

    const existing = await ctx.db
      .query('participants')
      .withIndex('by_trip_nameLower', (q) =>
        q.eq('tripId', trip._id).eq('nameLower', nameLower),
      )
      .unique()

    const now = Date.now()

    if (existing) {
      if (existing.isClaimed) {
        throw domainError(
          'ALREADY_CLAIMED',
          `"${existing.name}" is already claimed. Sign in with their 4-digit PIN.`,
        )
      }

      await ctx.db.patch(existing._id, {
        name,
        isClaimed: true,
        passcodeHash: hashHex,
        passcodeSalt: saltHex,
        failedPinAttempts: 0,
        pinLockedUntil: undefined,
        ...(hasExplicitUpi
          ? { upiId: upi.upiId, upiNumber: upi.upiNumber }
          : {}),
      })

      const sessionToken = await createSessionForParticipant(
        ctx,
        trip._id,
        existing._id,
        now,
      )
      const updated = (await ctx.db.get(existing._id)) ?? existing
      return {
        participantId: existing._id,
        sessionToken,
        participant: sanitizeParticipant(updated),
      }
    }

    const currentMembers = await ctx.db
      .query('participants')
      .withIndex('by_trip', (q) => q.eq('tripId', trip._id))
      .collect()

    const participantId = await ctx.db.insert('participants', {
      tripId: trip._id,
      name,
      nameLower,
      upiId: upi.upiId,
      upiNumber: upi.upiNumber,
      avatarColor: pickAvatarColor(currentMembers.length),
      isClaimed: true,
      passcodeHash: hashHex,
      passcodeSalt: saltHex,
      failedPinAttempts: 0,
      role: 'member',
      createdAt: now,
    })

    const sessionToken = await createSessionForParticipant(
      ctx,
      trip._id,
      participantId,
      now,
    )
    const created = (await ctx.db.get(participantId))!

    return {
      participantId,
      sessionToken,
      participant: sanitizeParticipant(created),
    }
  },
})

export const addManualParticipant = mutation({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    name: v.string(),
    upiHandle: v.optional(v.string()),
    upiId: v.optional(v.string()),
    upiNumber: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    await requireSession(ctx, args.sessionToken, trip._id)

    const { name, nameLower } = normalizeName(args.name)
    const upi = resolveUpiFields({
      upiHandle: args.upiHandle,
      upiId: args.upiId,
      upiNumber: args.upiNumber,
    })

    const existing = await ctx.db
      .query('participants')
      .withIndex('by_trip_nameLower', (q) =>
        q.eq('tripId', trip._id).eq('nameLower', nameLower),
      )
      .unique()
    if (existing) {
      throw domainError(
        'DUPLICATE_PARTICIPANT',
        `"${existing.name}" is already in this trip`,
      )
    }

    const currentMembers = await ctx.db
      .query('participants')
      .withIndex('by_trip', (q) => q.eq('tripId', trip._id))
      .collect()

    const participantId = await ctx.db.insert('participants', {
      tripId: trip._id,
      name,
      nameLower,
      upiId: upi.upiId,
      upiNumber: upi.upiNumber,
      avatarColor: pickAvatarColor(currentMembers.length),
      isClaimed: false,
      failedPinAttempts: 0,
      role: 'member',
      createdAt: Date.now(),
    })

    const created = (await ctx.db.get(participantId))!
    return {
      participant: sanitizeParticipant(created),
    }
  },
})

type UpiUpdateAttemptResult =
  | { ok: true; participant: SanitizedParticipant }
  | { ok: false; code: string; message: string }

export const attemptUpdateOwnUpiDetails = internalMutation({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    pin: v.optional(v.string()),
    upiHandle: v.optional(v.string()),
    upiId: v.optional(v.string()),
    upiNumber: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<UpiUpdateAttemptResult> => {
    const trip = await requireTripByCode(ctx, args.code)
    const { participant } = await requireSession(ctx, args.sessionToken, trip._id)

    if (!trip.isDemo) {
      if (!args.pin) {
        return {
          ok: false,
          code: 'PIN_REQUIRED',
          message: 'Your 4-digit PIN is required to update UPI payout details',
        }
      }
      const check = await verifyParticipantPinWithLockout(
        ctx,
        participant,
        args.pin,
        Date.now(),
      )
      if (!check.ok) {
        return check
      }
    }

    const upi = resolveUpiFields({
      upiHandle: args.upiHandle,
      upiId: args.upiId,
      upiNumber: args.upiNumber,
    })

    await ctx.db.patch(participant._id, {
      upiId: upi.upiId,
      upiNumber: upi.upiNumber,
    })

    const updated = (await ctx.db.get(participant._id))!
    return {
      ok: true,
      participant: sanitizeParticipant(updated),
    }
  },
})

export const updateOwnUpiDetails = action({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    pin: v.optional(v.string()),
    upiHandle: v.optional(v.string()),
    upiId: v.optional(v.string()),
    upiNumber: v.optional(v.string()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ participant: SanitizedParticipant }> => {
    const result = await ctx.runMutation(
      internal.participants.attemptUpdateOwnUpiDetails,
      args,
    )
    if (!result.ok) {
      throw domainError(result.code, result.message)
    }
    return { participant: result.participant }
  },
})

export const hostResetParticipantPin = mutation({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    targetParticipantId: v.id('participants'),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    const { participant: actor } = await requireSession(
      ctx,
      args.sessionToken,
      trip._id,
    )

    if (actor.role !== 'host') {
      throw domainError(
        'HOST_ONLY',
        'Only the trip host can reset another participant PIN',
      )
    }

    const target = await ctx.db.get(args.targetParticipantId)
    if (!target || target.tripId !== trip._id) {
      throw domainError(
        'PARTICIPANT_NOT_FOUND',
        'Target participant does not belong to this trip',
      )
    }
    if (target._id === actor._id) {
      throw domainError(
        'INVALID_OPERATION',
        'Host cannot reset their own claimed profile',
      )
    }

    await ctx.db.patch(target._id, {
      isClaimed: false,
      passcodeHash: undefined,
      passcodeSalt: undefined,
      failedPinAttempts: 0,
      pinLockedUntil: undefined,
    })
    await revokeParticipantSessions(ctx, target._id)

    const updated = (await ctx.db.get(target._id))!
    return {
      participant: sanitizeParticipant(updated),
    }
  },
})

export const deleteParticipant = mutation({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    targetParticipantId: v.id('participants'),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    await requireSession(ctx, args.sessionToken, trip._id)

    const target = await ctx.db.get(args.targetParticipantId)
    if (!target || target.tripId !== trip._id) {
      throw domainError(
        'PARTICIPANT_NOT_FOUND',
        'Participant does not belong to this trip',
      )
    }
    if (target.role === 'host') {
      throw domainError('FORBIDDEN', 'Trip host cannot be removed')
    }

    const [expenses, expenseItems, settlements] = await Promise.all([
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

    const usedInExpense = expenses.some(
      (exp) =>
        exp.paidById === target._id ||
        exp.participantIds.includes(target._id) ||
        exp.computedShares.some((s) => s.participantId === target._id),
    )
    if (usedInExpense) {
      throw domainError(
        'PARTICIPANT_IN_USE',
        `"${target.name}" cannot be removed because they are included in existing expenses`,
      )
    }

    const usedInItem = expenseItems.some((item) =>
      item.assignedParticipantIds.includes(target._id),
    )
    if (usedInItem) {
      throw domainError(
        'PARTICIPANT_IN_USE',
        `"${target.name}" cannot be removed because they are assigned to itemized bill entries`,
      )
    }

    const usedInSettlement = settlements.some(
      (s) =>
        s.fromParticipantId === target._id ||
        s.toParticipantId === target._id,
    )
    if (usedInSettlement) {
      throw domainError(
        'PARTICIPANT_IN_USE',
        `"${target.name}" cannot be removed because they have recorded settlements`,
      )
    }

    await revokeParticipantSessions(ctx, target._id)
    await ctx.db.delete(target._id)

    return { deletedId: target._id }
  },
})
