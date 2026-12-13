import { v } from 'convex/values'
import { computeSettlementProgress } from '../shared/math'
import { mutation, query } from './_generated/server'
import { CANONICAL_DEMO_CODE } from './demo'
import { hashPin } from './lib/crypto'
import {
  createSessionForParticipant,
  domainError,
  generateUniqueRoomCode,
  normalizeName,
  normalizeRoomCode,
  normalizeTripTitle,
  pickAvatarColor,
  requireSession,
  requireTripByCode,
  resolveSession,
  resolveOptionalUpiId,
  sanitizeParticipant,
} from './lib/guards'
import { loadTripLedgerData } from './lib/workspace'

export const createTrip = mutation({
  args: {
    name: v.string(),
    hostName: v.string(),
    pin: v.string(),
    upiId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const tripName = normalizeTripTitle(args.name)
    const hostIdentity = normalizeName(args.hostName)
    const { hashHex, saltHex } = await hashPin(args.pin)
    const upiId = resolveOptionalUpiId(args.upiId)

    const code = await generateUniqueRoomCode(ctx)
    const now = Date.now()

    const tripId = await ctx.db.insert('trips', {
      code,
      name: tripName,
      currency: 'INR',
      isDemo: false,
      createdAt: now,
    })

    const participantId = await ctx.db.insert('participants', {
      tripId,
      name: hostIdentity.name,
      nameLower: hostIdentity.nameLower,
      upiId,
      avatarColor: pickAvatarColor(0),
      isClaimed: true,
      passcodeHash: hashHex,
      passcodeSalt: saltHex,
      failedPinAttempts: 0,
      role: 'host',
      createdAt: now,
    })

    await ctx.db.patch(tripId, { hostParticipantId: participantId })
    const sessionToken = await createSessionForParticipant(
      ctx,
      tripId,
      participantId,
      now,
    )

    return {
      tripId,
      code,
      participantId,
      sessionToken,
    }
  },
})

export const getTripWorkspace = query({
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

    const [ledger, resolvedSession] = await Promise.all([
      loadTripLedgerData(ctx, trip),
      resolveSession(ctx, args.sessionToken, trip._id),
    ])

    return {
      trip,
      participants: ledger.sanitizedParticipants,
      currentParticipant: resolvedSession
        ? sanitizeParticipant(resolvedSession.participant)
        : null,
      expenses: ledger.expensesWithItems,
      settlements: ledger.settlements,
      dashboard: ledger.dashboard,
    }
  },
})

export const getTripsSummaryByCodes = query({
  args: {
    codes: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    const uniqueCodes: string[] = []
    const seen = new Set<string>()
    for (const raw of args.codes) {
      const normalized = raw.trim().toUpperCase()
      if (normalized.length === 0 || seen.has(normalized)) continue
      seen.add(normalized)
      uniqueCodes.push(normalized)
      if (uniqueCodes.length >= 20) break
    }

    const summaries = await Promise.all(
      uniqueCodes.map(async (code) => {
        const trip = await ctx.db
          .query('trips')
          .withIndex('by_code', (q) => q.eq('code', code))
          .unique()
        if (!trip) return null
        if (trip.isDemo && trip.code !== CANONICAL_DEMO_CODE) {
          return null
        }

        const ledger = await loadTripLedgerData(ctx, trip)
        const progress = computeSettlementProgress(
          ledger.dashboard.simplifiedTransfers,
          ledger.settlements,
        )
        return {
          code: trip.code,
          name: trip.name,
          isDemo: trip.isDemo,
          createdAt: trip.createdAt,
          participantCount: ledger.sanitizedParticipants.length,
          totalTripSpendPaise: ledger.dashboard.totalTripSpendPaise,
          remainingTransfersCount: ledger.dashboard.simplifiedTransfers.length,
          settledPaise: progress.settledPaise,
          totalToSettlePaise: progress.totalPoolPaise,
        }
      }),
    )

    return summaries.filter((item) => item !== null)
  },
})

export const updateTripName = mutation({
  args: {
    code: v.string(),
    sessionToken: v.string(),
    name: v.string(),
  },
  handler: async (ctx, args) => {
    const trip = await requireTripByCode(ctx, args.code)
    await requireSession(ctx, args.sessionToken, trip._id)

    const nextName = normalizeTripTitle(args.name)
    if (nextName === trip.name) {
      return { name: trip.name }
    }

    await ctx.db.patch(trip._id, { name: nextName })
    return { name: nextName }
  },
})

export const getTripPublicInfo = query({
  args: {
    code: v.string(),
  },
  handler: async (ctx, args) => {
    const code = args.code.trim().toUpperCase()
    if (!code) {
      throw domainError('INVALID_ROOM_CODE', 'Room code cannot be empty')
    }
    const trip = await ctx.db
      .query('trips')
      .withIndex('by_code', (q) => q.eq('code', code))
      .unique()
    if (!trip) return null

    const ledger = await loadTripLedgerData(ctx, trip)
    return {
      trip,
      participants: ledger.sanitizedParticipants,
      dashboard: ledger.dashboard,
    }
  },
})
