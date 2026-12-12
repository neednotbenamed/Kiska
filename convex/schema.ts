import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

export default defineSchema({
  trips: defineTable({
    code: v.string(),
    name: v.string(),
    currency: v.literal('INR'),
    hostParticipantId: v.optional(v.id('participants')),
    isDemo: v.boolean(),
    createdAt: v.number(),
  }).index('by_code', ['code']),

  participants: defineTable({
    tripId: v.id('trips'),
    name: v.string(),
    nameLower: v.string(),
    upiId: v.optional(v.string()),
    upiNumber: v.optional(v.string()),
    avatarColor: v.string(),
    isClaimed: v.boolean(),
    passcodeHash: v.optional(v.string()),
    passcodeSalt: v.optional(v.string()),
    failedPinAttempts: v.number(),
    pinLockedUntil: v.optional(v.number()),
    role: v.union(v.literal('host'), v.literal('member')),
    createdAt: v.number(),
  })
    .index('by_trip', ['tripId'])
    .index('by_trip_nameLower', ['tripId', 'nameLower']),

  sessions: defineTable({
    tokenHash: v.string(),
    tripId: v.id('trips'),
    participantId: v.id('participants'),
    createdAt: v.number(),
    expiresAt: v.number(),
  })
    .index('by_tokenHash', ['tokenHash'])
    .index('by_participant', ['participantId'])
    .index('by_trip', ['tripId']),

  expenses: defineTable({
    tripId: v.id('trips'),
    title: v.string(),
    paidById: v.id('participants'),
    createdById: v.id('participants'),
    splitMode: v.union(
      v.literal('equal'),
      v.literal('subset'),
      v.literal('itemized'),
    ),
    totalPaise: v.number(),
    subtotalPaise: v.number(),
    totalTaxPaise: v.number(),
    adjustmentPaise: v.number(),
    participantIds: v.array(v.id('participants')),
    computedShares: v.array(
      v.object({
        participantId: v.id('participants'),
        sharePaise: v.number(),
        roundingDeltaPaise: v.number(),
      }),
    ),
    expenseDate: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index('by_trip', ['tripId']),

  expenseItems: defineTable({
    expenseId: v.id('expenses'),
    tripId: v.id('trips'),
    name: v.string(),
    basePaise: v.number(),
    gstBps: v.number(),
    taxPaise: v.number(),
    totalPaise: v.number(),
    assignedParticipantIds: v.array(v.id('participants')),
  })
    .index('by_expense', ['expenseId'])
    .index('by_trip', ['tripId']),

  settlements: defineTable({
    tripId: v.id('trips'),
    fromParticipantId: v.id('participants'),
    toParticipantId: v.id('participants'),
    amountPaise: v.number(),
    note: v.optional(v.string()),
    createdById: v.id('participants'),
    paidAt: v.number(),
  }).index('by_trip', ['tripId']),
})
