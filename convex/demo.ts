import {
  calculateItemizedBillPaise,
  parsePercentToBps,
  parseRupeesToPaise,
  splitAmountPaise,
} from '../shared/math'
import type { Id } from './_generated/dataModel'
import { mutation } from './_generated/server'
import { hashPin } from './lib/crypto'
import {
  createSessionForParticipant,
  generateUniqueRoomCode,
  pickAvatarColor,
} from './lib/guards'

export const createArunachalDemoTrip = mutation({
  args: {},
  handler: async (ctx) => {
    const code = await generateUniqueRoomCode(ctx)
    const now = Date.now()
    const { hashHex, saltHex } = await hashPin('1234')

    const tripId = await ctx.db.insert('trips', {
      code,
      name: 'Arunachal Pradesh Trip',
      currency: 'INR',
      isDemo: true,
      createdAt: now,
    })

    const aaravId = await ctx.db.insert('participants', {
      tripId,
      name: 'Aarav',
      nameLower: 'aarav',
      upiId: 'aarav@okaxis',
      avatarColor: pickAvatarColor(0),
      isClaimed: true,
      passcodeHash: hashHex,
      passcodeSalt: saltHex,
      failedPinAttempts: 0,
      role: 'host',
      createdAt: now,
    })

    const bhavyaId = await ctx.db.insert('participants', {
      tripId,
      name: 'Bhavya',
      nameLower: 'bhavya',
      upiId: 'bhavya@okicici',
      avatarColor: pickAvatarColor(1),
      isClaimed: true,
      passcodeHash: hashHex,
      passcodeSalt: saltHex,
      failedPinAttempts: 0,
      role: 'member',
      createdAt: now + 1,
    })

    const charanId = await ctx.db.insert('participants', {
      tripId,
      name: 'Charan',
      nameLower: 'charan',
      upiId: 'charan@oksbi',
      avatarColor: pickAvatarColor(2),
      isClaimed: true,
      passcodeHash: hashHex,
      passcodeSalt: saltHex,
      failedPinAttempts: 0,
      role: 'member',
      createdAt: now + 2,
    })

    const diyaId = await ctx.db.insert('participants', {
      tripId,
      name: 'Diya',
      nameLower: 'diya',
      upiNumber: '9876543210',
      avatarColor: pickAvatarColor(3),
      isClaimed: true,
      passcodeHash: hashHex,
      passcodeSalt: saltHex,
      failedPinAttempts: 0,
      role: 'member',
      createdAt: now + 3,
    })

    await ctx.db.patch(tripId, { hostParticipantId: aaravId })

    const allMemberIds: Id<'participants'>[] = [
      aaravId,
      bhavyaId,
      charanId,
      diyaId,
    ]

    // Expense 1: Tawang Roadside Momos (₹400 Equal, paid by Aarav)
    const momosTotal = parseRupeesToPaise('400.00')
    const momosShares = splitAmountPaise(momosTotal, allMemberIds, aaravId)
    await ctx.db.insert('expenses', {
      tripId,
      title: 'Tawang Roadside Momos',
      paidById: aaravId,
      createdById: aaravId,
      splitMode: 'equal',
      totalPaise: momosTotal,
      subtotalPaise: momosTotal,
      totalTaxPaise: 0,
      adjustmentPaise: 0,
      participantIds: allMemberIds,
      computedShares: momosShares.map((s) => ({
        participantId: s.participantId as Id<'participants'>,
        sharePaise: s.amountPaise,
        roundingDeltaPaise: s.roundingDeltaPaise,
      })),
      expenseDate: '2026-11-12',
      createdAt: now + 10,
      updatedAt: now + 10,
    })

    // Expense 2: Shared Sumo Cab (₹900 Subset [Bhavya, Charan, Diya], paid by Bhavya)
    const cabTotal = parseRupeesToPaise('900.00')
    const cabParticipants: Id<'participants'>[] = [bhavyaId, charanId, diyaId]
    const cabShares = splitAmountPaise(cabTotal, cabParticipants, bhavyaId)
    await ctx.db.insert('expenses', {
      tripId,
      title: 'Shared Sumo Cab',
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
      expenseDate: '2026-11-13',
      createdAt: now + 20,
      updatedAt: now + 20,
    })

    // Expense 3: Bomdila Restaurant (₹1,110 Itemized with per-dish GST, paid by Charan)
    const rawItems = [
      {
        id: 'thukpa',
        name: 'Thukpa',
        basePaise: parseRupeesToPaise('600'),
        gstBps: parsePercentToBps(5),
        participantIds: [aaravId, bhavyaId, charanId],
      },
      {
        id: 'platter',
        name: 'Special Platter',
        basePaise: parseRupeesToPaise('400'),
        gstBps: parsePercentToBps(18),
        participantIds: [diyaId],
      },
      {
        id: 'water',
        name: 'Bottled Water',
        basePaise: parseRupeesToPaise('8'),
        gstBps: parsePercentToBps(0),
        participantIds: allMemberIds,
      },
    ]

    const bomdilaBill = calculateItemizedBillPaise({
      payerId: charanId,
      items: rawItems,
    })

    const bomdilaExpenseId = await ctx.db.insert('expenses', {
      tripId,
      title: 'Bomdila Restaurant',
      paidById: charanId,
      createdById: charanId,
      splitMode: 'itemized',
      totalPaise: bomdilaBill.grandTotalPaise,
      subtotalPaise: bomdilaBill.subtotalPaise,
      totalTaxPaise: bomdilaBill.totalTaxPaise,
      adjustmentPaise: bomdilaBill.adjustmentPaise,
      participantIds: allMemberIds,
      computedShares: bomdilaBill.shares.map((s) => ({
        participantId: s.participantId as Id<'participants'>,
        sharePaise: s.amountPaise,
        roundingDeltaPaise: 0,
      })),
      expenseDate: '2026-11-14',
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

    const sessionToken = await createSessionForParticipant(
      ctx,
      tripId,
      charanId,
      now,
    )

    return {
      code,
      sessionToken,
      participantId: charanId,
    }
  },
})
