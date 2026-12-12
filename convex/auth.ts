import { v } from 'convex/values'
import { internal } from './_generated/api'
import { action, internalMutation, mutation, query } from './_generated/server'
import { hashSessionToken } from './lib/crypto'
import {
  createSessionForParticipant,
  domainError,
  normalizeRoomCode,
  requireTripByCode,
  resolveSession,
  sanitizeParticipant,
  verifyParticipantPinWithLockout,
  type SanitizedParticipant,
} from './lib/guards'

type PinLoginAttemptResult =
  | {
      ok: true
      sessionToken: string
      participant: SanitizedParticipant
    }
  | {
      ok: false
      code: string
      message: string
    }

export const attemptPinLogin = internalMutation({
  args: {
    code: v.string(),
    participantId: v.id('participants'),
    pin: v.string(),
  },
  handler: async (ctx, args): Promise<PinLoginAttemptResult> => {
    const trip = await requireTripByCode(ctx, args.code)
    const participant = await ctx.db.get(args.participantId)
    if (!participant || participant.tripId !== trip._id) {
      throw domainError(
        'PARTICIPANT_NOT_FOUND',
        'Participant does not belong to this room',
      )
    }
    if (!participant.isClaimed) {
      throw domainError(
        'UNCLAIMED_PARTICIPANT',
        'Profile is unclaimed; join using your name to set a PIN',
      )
    }

    const now = Date.now()
    const check = await verifyParticipantPinWithLockout(
      ctx,
      participant,
      args.pin,
      now,
    )
    if (!check.ok) {
      return check
    }

    const sessionToken = await createSessionForParticipant(
      ctx,
      trip._id,
      participant._id,
      now,
    )
    const refreshed = (await ctx.db.get(participant._id)) ?? participant

    return {
      ok: true,
      sessionToken,
      participant: sanitizeParticipant(refreshed),
    }
  },
})

export const loginWithPin = action({
  args: {
    code: v.string(),
    participantId: v.id('participants'),
    pin: v.string(),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ sessionToken: string; participant: SanitizedParticipant }> => {
    const result = await ctx.runMutation(internal.auth.attemptPinLogin, args)
    if (!result.ok) {
      throw domainError(result.code, result.message)
    }
    return {
      sessionToken: result.sessionToken,
      participant: result.participant,
    }
  },
})

export const switchDemoPerspective = mutation({
  args: {
    code: v.string(),
    participantId: v.id('participants'),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    if (!trip.isDemo) {
      throw domainError(
        'FORBIDDEN',
        'Perspective switching without PIN is only available in demo rooms',
      )
    }

    const participant = await ctx.db.get(args.participantId)
    if (!participant || participant.tripId !== trip._id) {
      throw domainError(
        'PARTICIPANT_NOT_FOUND',
        'Demo participant does not belong to this room',
      )
    }

    const sessionToken = await createSessionForParticipant(
      ctx,
      trip._id,
      participant._id,
      Date.now(),
    )

    return {
      sessionToken,
      participant: sanitizeParticipant(participant),
    }
  },
})

export const logoutSession = mutation({
  args: {
    sessionToken: v.string(),
  },
  handler: async (ctx, args) => {
    if (args.sessionToken.trim().length === 0) {
      return { loggedOut: false }
    }
    const tokenHash = await hashSessionToken(args.sessionToken.trim())
    const session = await ctx.db
      .query('sessions')
      .withIndex('by_tokenHash', (q) => q.eq('tokenHash', tokenHash))
      .unique()
    if (!session) {
      return { loggedOut: false }
    }
    await ctx.db.delete(session._id)
    return { loggedOut: true }
  },
})

export const getCurrentSession = query({
  args: {
    code: v.string(),
    sessionToken: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const code = normalizeRoomCode(args.code)
    const trip = await ctx.db
      .query('trips')
      .withIndex('by_code', (q) => q.eq('code', code))
      .unique()
    if (!trip) {
      return null
    }

    const resolved = await resolveSession(ctx, args.sessionToken, trip._id)
    if (!resolved) {
      return null
    }
    return sanitizeParticipant(resolved.participant)
  },
})
