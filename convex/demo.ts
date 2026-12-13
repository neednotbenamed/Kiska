import {
  calculateItemizedBillPaise,
  computeSettlementProgress,
  computeTripBalances,
  parsePercentToBps,
  parseRupeesToPaise,
  simplifyDebts,
  splitAmountPaise,
  type BalanceExpenseInput,
} from '../shared/math'
import type { Id } from './_generated/dataModel'
import { mutation, query, type MutationCtx } from './_generated/server'
import { hashPin } from './lib/crypto'
import {
  createSessionForParticipant,
  domainError,
  pickAvatarColor,
} from './lib/guards'
import { loadTripLedgerData } from './lib/workspace'

export const CANONICAL_DEMO_CODE = 'ARUN26'

const ARUNACHAL_DEMO_NAME = 'Arunachal Pradesh Trip'
const ARUNACHAL_BASELINE_SPEND_PAISE = 241000

const ARUNACHAL_DEMO_SEED = {
  code: CANONICAL_DEMO_CODE,
  name: ARUNACHAL_DEMO_NAME,
  members: [
    { id: 'aarav', name: 'Aarav', upiId: 'aarav@okaxis', role: 'member' as const },
    { id: 'bhavya', name: 'Bhavya', upiId: 'bhavya@kotak', role: 'member' as const },
    { id: 'charan', name: 'Charan', upiId: 'charan@oksbi', role: 'host' as const },
    { id: 'diya', name: 'Diya', upiId: 'diya@ybl', role: 'member' as const },
  ],
  momos: {
    title: 'Tawang Roadside Momos',
    amountRupees: '400.00',
    date: '2026-11-12',
    payerKey: 'aarav' as const,
  },
  cab: {
    title: 'Shared Sumo Cab',
    amountRupees: '900.00',
    date: '2026-11-13',
    payerKey: 'bhavya' as const,
    participantKeys: ['bhavya', 'charan', 'diya'] as const,
  },
  bomdila: {
    title: 'Bomdila Restaurant',
    date: '2026-11-14',
    payerKey: 'charan' as const,
    items: [
      {
        id: 'thukpa',
        name: 'Thukpa',
        baseRupees: '600',
        gstPercent: 5,
        dinerKeys: ['aarav', 'bhavya', 'charan'] as const,
      },
      {
        id: 'platter',
        name: 'Special Platter',
        baseRupees: '400',
        gstPercent: 18,
        dinerKeys: ['diya'] as const,
      },
      {
        id: 'water',
        name: 'Bottled Water',
        baseRupees: '8',
        gstPercent: 0,
        dinerKeys: ['aarav', 'bhavya', 'charan', 'diya'] as const,
      },
    ],
  },
} as const

interface DemoPreviewExpense {
  title: string
  modeLabel: string
  totalPaise: number
}

interface DemoSummaryPayload {
  exists: boolean
  code: string
  name: string
  totalTripSpendPaise: number
  participantCount: number
  expenseCount: number
  remainingPaymentsCount: number
  settledPaise: number
  totalToSettlePaise: number
  progressRatio: number
  previewExpenses: DemoPreviewExpense[]
  isModified: boolean
}

function formatModeLabel(
  splitMode: 'equal' | 'subset' | 'itemized',
  participantCount: number,
): string {
  if (splitMode === 'equal') return `Equal (${String(participantCount)})`
  if (splitMode === 'subset') return `Subset (${String(participantCount)})`
  return 'Itemized GST'
}

function buildBaselineDemoSummary(): DemoSummaryPayload {
  const momosTotal = parseRupeesToPaise(ARUNACHAL_DEMO_SEED.momos.amountRupees)
  const cabTotal = parseRupeesToPaise(ARUNACHAL_DEMO_SEED.cab.amountRupees)
  const bomdilaBill = calculateItemizedBillPaise({
    payerId: ARUNACHAL_DEMO_SEED.bomdila.payerKey,
    items: ARUNACHAL_DEMO_SEED.bomdila.items.map((item) => ({
      id: item.id,
      name: item.name,
      basePaise: parseRupeesToPaise(item.baseRupees),
      gstBps: parsePercentToBps(item.gstPercent),
      participantIds: [...item.dinerKeys],
    })),
  })

  const mathParticipants = ARUNACHAL_DEMO_SEED.members.map((m) => ({
    id: m.id,
    name: m.name,
  }))
  const mathExpenses: BalanceExpenseInput[] = [
    {
      id: 'seed-momos',
      title: ARUNACHAL_DEMO_SEED.momos.title,
      splitType: 'equal',
      payerId: ARUNACHAL_DEMO_SEED.momos.payerKey,
      totalPaise: momosTotal,
      participantIds: ARUNACHAL_DEMO_SEED.members.map((m) => m.id),
    },
    {
      id: 'seed-cab',
      title: ARUNACHAL_DEMO_SEED.cab.title,
      splitType: 'subset',
      payerId: ARUNACHAL_DEMO_SEED.cab.payerKey,
      totalPaise: cabTotal,
      participantIds: [...ARUNACHAL_DEMO_SEED.cab.participantKeys],
    },
    {
      id: 'seed-bomdila',
      title: ARUNACHAL_DEMO_SEED.bomdila.title,
      splitType: 'itemized',
      payerId: ARUNACHAL_DEMO_SEED.bomdila.payerKey,
      items: ARUNACHAL_DEMO_SEED.bomdila.items.map((item) => ({
        id: item.id,
        name: item.name,
        basePaise: parseRupeesToPaise(item.baseRupees),
        gstBps: parsePercentToBps(item.gstPercent),
        participantIds: [...item.dinerKeys],
      })),
    },
  ]

  const computed = computeTripBalances(mathParticipants, mathExpenses, [])
  const transfers = simplifyDebts(computed.balances)
  const progress = computeSettlementProgress(transfers, [])

  return {
    exists: false,
    code: CANONICAL_DEMO_CODE,
    name: ARUNACHAL_DEMO_SEED.name,
    totalTripSpendPaise: computed.totalTripSpendPaise,
    participantCount: ARUNACHAL_DEMO_SEED.members.length,
    expenseCount: 3,
    remainingPaymentsCount: transfers.length,
    settledPaise: progress.settledPaise,
    totalToSettlePaise: progress.totalPoolPaise,
    progressRatio:
      progress.totalPoolPaise > 0
        ? progress.settledPaise / progress.totalPoolPaise
        : 0,
    previewExpenses: [
      {
        title: ARUNACHAL_DEMO_SEED.bomdila.title,
        modeLabel: 'Itemized GST',
        totalPaise: bomdilaBill.grandTotalPaise,
      },
      {
        title: ARUNACHAL_DEMO_SEED.cab.title,
        modeLabel: `Subset (${String(ARUNACHAL_DEMO_SEED.cab.participantKeys.length)})`,
        totalPaise: cabTotal,
      },
      {
        title: ARUNACHAL_DEMO_SEED.momos.title,
        modeLabel: `Equal (${String(ARUNACHAL_DEMO_SEED.members.length)})`,
        totalPaise: momosTotal,
      },
    ],
    isModified: false,
  }
}

async function seedArunachalDemoLedger(
  ctx: MutationCtx,
  tripId: Id<'trips'>,
  now: number,
): Promise<{
  hostId: Id<'participants'>
  charanId: Id<'participants'>
}> {
  const memberIdMap = new Map<string, Id<'participants'>>()
  const orderedIds: Id<'participants'>[] = []

  for (let i = 0; i < ARUNACHAL_DEMO_SEED.members.length; i += 1) {
    const member = ARUNACHAL_DEMO_SEED.members[i]!
    const { hashHex, saltHex } = await hashPin('1111')
    const participantId = await ctx.db.insert('participants', {
      tripId,
      name: member.name,
      nameLower: member.name.toLowerCase(),
      upiId: member.upiId,
      avatarColor: pickAvatarColor(i),
      isClaimed: true,
      passcodeHash: hashHex,
      passcodeSalt: saltHex,
      failedPinAttempts: 0,
      role: member.role,
      createdAt: now + i,
    })
    memberIdMap.set(member.id, participantId)
    orderedIds.push(participantId)
  }

  const aaravId = memberIdMap.get('aarav')!
  const bhavyaId = memberIdMap.get('bhavya')!
  const charanId = memberIdMap.get('charan')!

  await ctx.db.patch(tripId, { hostParticipantId: charanId })

  // Expense 1: Tawang Roadside Momos (Equal, paid by Aarav)
  const momosTotal = parseRupeesToPaise(ARUNACHAL_DEMO_SEED.momos.amountRupees)
  const momosShares = splitAmountPaise(momosTotal, orderedIds, aaravId)
  await ctx.db.insert('expenses', {
    tripId,
    title: ARUNACHAL_DEMO_SEED.momos.title,
    paidById: aaravId,
    createdById: aaravId,
    splitMode: 'equal',
    totalPaise: momosTotal,
    subtotalPaise: momosTotal,
    totalTaxPaise: 0,
    adjustmentPaise: 0,
    participantIds: orderedIds,
    computedShares: momosShares.map((s) => ({
      participantId: s.participantId as Id<'participants'>,
      sharePaise: s.amountPaise,
      roundingDeltaPaise: s.roundingDeltaPaise,
    })),
    expenseDate: ARUNACHAL_DEMO_SEED.momos.date,
    createdAt: now + 10,
    updatedAt: now + 10,
  })

  // Expense 2: Shared Sumo Cab (Subset)
  const cabTotal = parseRupeesToPaise(ARUNACHAL_DEMO_SEED.cab.amountRupees)
  const cabParticipants = ARUNACHAL_DEMO_SEED.cab.participantKeys.map(
    (k) => memberIdMap.get(k)!,
  )
  const cabShares = splitAmountPaise(cabTotal, cabParticipants, bhavyaId)
  await ctx.db.insert('expenses', {
    tripId,
    title: ARUNACHAL_DEMO_SEED.cab.title,
    paidById: bhavyaId,
    createdById: bhavyaId,
    splitMode: 'subset',
    totalPaise: cabTotal,
    subtotalPaise: cabTotal,
    totalTaxPaise: 0,
    adjustmentPaise: 0,
    participantIds: cabParticipants,
    computedShares: cabShares.map((s) => ({
      participantId: s.participantId as Id<'participants'>,
      sharePaise: s.amountPaise,
      roundingDeltaPaise: s.roundingDeltaPaise,
    })),
    expenseDate: ARUNACHAL_DEMO_SEED.cab.date,
    createdAt: now + 20,
    updatedAt: now + 20,
  })

  // Expense 3: Bomdila Restaurant (Itemized GST)
  const rawItems = ARUNACHAL_DEMO_SEED.bomdila.items.map((item) => ({
    id: item.id,
    name: item.name,
    basePaise: parseRupeesToPaise(item.baseRupees),
    gstBps: parsePercentToBps(item.gstPercent),
    participantIds: item.dinerKeys.map((k) => memberIdMap.get(k)!),
  }))

  const bomdilaBill = calculateItemizedBillPaise({
    payerId: charanId,
    items: rawItems,
  })

  const bomdilaExpenseId = await ctx.db.insert('expenses', {
    tripId,
    title: ARUNACHAL_DEMO_SEED.bomdila.title,
    paidById: charanId,
    createdById: charanId,
    splitMode: 'itemized',
    totalPaise: bomdilaBill.grandTotalPaise,
    subtotalPaise: bomdilaBill.subtotalPaise,
    totalTaxPaise: bomdilaBill.totalTaxPaise,
    adjustmentPaise: bomdilaBill.adjustmentPaise,
    participantIds: orderedIds,
    computedShares: bomdilaBill.shares.map((s) => ({
      participantId: s.participantId as Id<'participants'>,
      sharePaise: s.amountPaise,
      roundingDeltaPaise: 0,
    })),
    expenseDate: ARUNACHAL_DEMO_SEED.bomdila.date,
    createdAt: now + 30,
    updatedAt: now + 30,
  })

  await Promise.all(
    bomdilaBill.items.map((item, index) =>
      ctx.db.insert('expenseItems', {
        expenseId: bomdilaExpenseId,
        tripId,
        name: item.name,
        basePaise: item.basePaise,
        gstBps: item.gstBps,
        taxPaise: item.taxPaise,
        totalPaise: item.totalPaise,
        assignedParticipantIds: rawItems[index]!.participantIds,
      }),
    ),
  )

  return { hostId: charanId, charanId }
}

async function seedAndOpenDemoSession(
  ctx: MutationCtx,
  tripId: Id<'trips'>,
  now: number,
) {
  const { charanId } = await seedArunachalDemoLedger(ctx, tripId, now)
  const sessionToken = await createSessionForParticipant(
    ctx,
    tripId,
    charanId,
    now,
  )
  return {
    tripId,
    code: CANONICAL_DEMO_CODE,
    participantId: charanId,
    sessionToken,
  }
}

export const openArunachalDemoTrip = mutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now()
    const existing = await ctx.db
      .query('trips')
      .withIndex('by_code', (q) => q.eq('code', CANONICAL_DEMO_CODE))
      .unique()

    if (!existing) {
      const tripId = await ctx.db.insert('trips', {
        code: CANONICAL_DEMO_CODE,
        name: ARUNACHAL_DEMO_NAME,
        currency: 'INR',
        isDemo: true,
        createdAt: now,
      })
      return seedAndOpenDemoSession(ctx, tripId, now)
    }

    if (!existing.isDemo) {
      throw domainError(
        'FORBIDDEN',
        'Canonical demo room code belongs to a non-demo trip',
      )
    }

    const participants = await ctx.db
      .query('participants')
      .withIndex('by_trip', (q) => q.eq('tripId', existing._id))
      .collect()
    participants.sort((a, b) => a.createdAt - b.createdAt)

    const defaultParticipant =
      participants.find((p) => p.nameLower === 'charan') ?? participants[0]
    if (!defaultParticipant) {
      return seedAndOpenDemoSession(ctx, existing._id, now)
    }

    const sessionToken = await createSessionForParticipant(
      ctx,
      existing._id,
      defaultParticipant._id,
      now,
    )

    return {
      tripId: existing._id,
      code: CANONICAL_DEMO_CODE,
      participantId: defaultParticipant._id,
      sessionToken,
    }
  },
})

export const resetArunachalDemoTrip = mutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now()
    const existing = await ctx.db
      .query('trips')
      .withIndex('by_code', (q) => q.eq('code', CANONICAL_DEMO_CODE))
      .unique()

    let tripId: Id<'trips'>
    if (!existing) {
      tripId = await ctx.db.insert('trips', {
        code: CANONICAL_DEMO_CODE,
        name: ARUNACHAL_DEMO_NAME,
        currency: 'INR',
        isDemo: true,
        createdAt: now,
      })
    } else {
      if (!existing.isDemo) {
        throw domainError(
          'FORBIDDEN',
          'Canonical demo room code belongs to a non-demo trip',
        )
      }
      tripId = existing._id

      const [items, expenses, settlements, sessions, participants] =
        await Promise.all([
          ctx.db
            .query('expenseItems')
            .withIndex('by_trip', (q) => q.eq('tripId', tripId))
            .collect(),
          ctx.db
            .query('expenses')
            .withIndex('by_trip', (q) => q.eq('tripId', tripId))
            .collect(),
          ctx.db
            .query('settlements')
            .withIndex('by_trip', (q) => q.eq('tripId', tripId))
            .collect(),
          ctx.db
            .query('sessions')
            .withIndex('by_trip', (q) => q.eq('tripId', tripId))
            .collect(),
          ctx.db
            .query('participants')
            .withIndex('by_trip', (q) => q.eq('tripId', tripId))
            .collect(),
        ])

      await Promise.all([
        ...items.map((doc) => ctx.db.delete(doc._id)),
        ...expenses.map((doc) => ctx.db.delete(doc._id)),
        ...settlements.map((doc) => ctx.db.delete(doc._id)),
        ...sessions.map((doc) => ctx.db.delete(doc._id)),
        ...participants.map((doc) => ctx.db.delete(doc._id)),
      ])

      await ctx.db.patch(tripId, {
        name: ARUNACHAL_DEMO_NAME,
        hostParticipantId: undefined,
      })
    }

    return seedAndOpenDemoSession(ctx, tripId, now)
  },
})

export const getDemoSummary = query({
  args: {},
  handler: async (ctx): Promise<DemoSummaryPayload> => {
    const trip = await ctx.db
      .query('trips')
      .withIndex('by_code', (q) => q.eq('code', CANONICAL_DEMO_CODE))
      .unique()

    if (!trip) {
      return buildBaselineDemoSummary()
    }

    const ledger = await loadTripLedgerData(ctx, trip)
    const progress = computeSettlementProgress(
      ledger.dashboard.simplifiedTransfers,
      ledger.settlements,
    )

    const expenseCount = ledger.expensesWithItems.length
    const progressRatio =
      progress.totalPoolPaise > 0
        ? progress.settledPaise / progress.totalPoolPaise
        : expenseCount > 0
          ? 1
          : 0

    const remainingPaymentsCount = ledger.dashboard.simplifiedTransfers.length
    const isModified =
      ledger.settlements.length > 0 ||
      expenseCount !== 3 ||
      remainingPaymentsCount !== 3 ||
      ledger.dashboard.totalTripSpendPaise !== ARUNACHAL_BASELINE_SPEND_PAISE ||
      ledger.sanitizedParticipants.length !== 4 ||
      trip.name !== ARUNACHAL_DEMO_NAME ||
      !ARUNACHAL_DEMO_SEED.members.every((seedMember) =>
        ledger.sanitizedParticipants.some(
          (p) => p.name === seedMember.name && p.upiId === seedMember.upiId,
        ),
      )

    return {
      exists: true,
      code: CANONICAL_DEMO_CODE,
      name: trip.name,
      totalTripSpendPaise: ledger.dashboard.totalTripSpendPaise,
      participantCount: ledger.sanitizedParticipants.length,
      expenseCount,
      remainingPaymentsCount: ledger.dashboard.simplifiedTransfers.length,
      settledPaise: progress.settledPaise,
      totalToSettlePaise: progress.totalPoolPaise,
      progressRatio,
      previewExpenses: ledger.expensesWithItems.slice(0, 3).map((exp) => ({
        title: exp.title,
        modeLabel: formatModeLabel(exp.splitMode, exp.participantIds.length),
        totalPaise: exp.totalPaise,
      })),
      isModified,
    }
  },
})
