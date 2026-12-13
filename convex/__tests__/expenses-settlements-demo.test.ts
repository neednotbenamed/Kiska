// @vitest-environment edge-runtime
import { ConvexError } from 'convex/values'
import { describe, expect, it } from 'vitest'
import { api } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import { assertNoSecretFields, createBackendTest } from '../../tests/convexHelpers'

async function expectConvexErrorCode(
  promise: Promise<unknown>,
  expectedCode: string,
): Promise<void> {
  try {
    await promise
    throw new Error(`Expected ConvexError(${expectedCode}), but resolved`)
  } catch (err) {
    expect(err).toBeInstanceOf(ConvexError)
    const data = (err as ConvexError<{ code: string; message: string }>).data
    expect(data.code).toBe(expectedCode)
  }
}

describe('Convex expenses, settlements, and Arunachal demo seeder', () => {
  it('computes itemized GST server-side, cascade-deletes child items, and handles repayments + retroactive edits', async () => {
    const t = createBackendTest()
    const aarav = await t.mutation(api.trips.createTrip, {
      name: 'Pondicherry',
      hostName: 'Aarav',
      pin: '1234',
    })
    const bhavya = await t.mutation(api.participants.joinOrClaimParticipant, {
      code: aarav.code,
      name: 'Bhavya',
      pin: '2345',
    })

    // Create itemized bill (server calculates ₹600 + 5% GST = ₹630 = 63000)
    const exp = await t.mutation(api.expenses.createExpense, {
      code: aarav.code,
      sessionToken: aarav.sessionToken,
      title: 'Cafe Dinner',
      paidById: aarav.participantId,
      splitMode: 'itemized',
      expenseDate: '2026-12-03',
      items: [
        {
          name: 'Pasta',
          basePaise: 60000,
          gstBps: 500,
          assignedParticipantIds: [aarav.participantId, bhavya.participantId],
        },
      ],
    })
    expect(exp.totalPaise).toBe(63000)

    // Partial repayment of ₹200 (20000) preserves totalTripSpendPaise (63000)
    const settlement = await t.mutation(api.settlements.recordSettlement, {
      code: aarav.code,
      sessionToken: bhavya.sessionToken,
      fromParticipantId: bhavya.participantId,
      toParticipantId: aarav.participantId,
      amountPaise: 20000,
    })

    // Overpayment (> remaining ₹115 = 11500) is rejected
    await expectConvexErrorCode(
      t.mutation(api.settlements.recordSettlement, {
        code: aarav.code,
        sessionToken: bhavya.sessionToken,
        fromParticipantId: bhavya.participantId,
        toParticipantId: aarav.participantId,
        amountPaise: 12000,
      }),
      'OVERPAYMENT',
    )

    // Non-debtor cannot pay
    await expectConvexErrorCode(
      t.mutation(api.settlements.recordSettlement, {
        code: aarav.code,
        sessionToken: aarav.sessionToken,
        fromParticipantId: aarav.participantId,
        toParticipantId: bhavya.participantId,
        amountPaise: 1000,
      }),
      'INVALID_SETTLEMENT',
    )

    const ws1 = await t.query(api.trips.getTripWorkspace, { code: aarav.code })
    expect(ws1!.dashboard.totalTripSpendPaise).toBe(63000)
    expect(ws1!.dashboard.simplifiedTransfers).toEqual([
      {
        fromParticipantId: bhavya.participantId,
        toParticipantId: aarav.participantId,
        amountPaise: 11500,
      },
    ])

    // Retroactive downward edit of expense to ₹300 (30000) flips direction into a ₹50 refund
    await t.mutation(api.expenses.updateExpense, {
      code: aarav.code,
      sessionToken: aarav.sessionToken,
      expenseId: exp.expenseId,
      title: 'Cafe Dinner (corrected)',
      paidById: aarav.participantId,
      splitMode: 'equal',
      expenseDate: '2026-12-03',
      amountPaise: 30000,
    })

    const ws2 = await t.query(api.trips.getTripWorkspace, { code: aarav.code })
    expect(ws2!.dashboard.totalTripSpendPaise).toBe(30000)
    expect(ws2!.dashboard.simplifiedTransfers).toEqual([
      {
        fromParticipantId: aarav.participantId,
        toParticipantId: bhavya.participantId,
        amountPaise: 5000,
      },
    ])

    // Undo settlement restores original ₹150 transfer
    await t.mutation(api.settlements.deleteSettlement, {
      code: aarav.code,
      sessionToken: aarav.sessionToken,
      settlementId: settlement.settlementId,
    })

    const ws3 = await t.query(api.trips.getTripWorkspace, { code: aarav.code })
    expect(ws3!.dashboard.simplifiedTransfers).toEqual([
      {
        fromParticipantId: bhavya.participantId,
        toParticipantId: aarav.participantId,
        amountPaise: 15000,
      },
    ])

    // Add another itemized bill then delete it -> verify child expenseItems cascade-delete
    const exp2 = await t.mutation(api.expenses.createExpense, {
      code: aarav.code,
      sessionToken: aarav.sessionToken,
      title: 'Snacks',
      paidById: aarav.participantId,
      splitMode: 'itemized',
      expenseDate: '2026-12-03',
      items: [
        {
          name: 'Tea',
          basePaise: 1000,
          gstBps: 500,
          assignedParticipantIds: [aarav.participantId],
        },
      ],
    })
    await t.mutation(api.expenses.deleteExpense, {
      code: aarav.code,
      sessionToken: aarav.sessionToken,
      expenseId: exp2.expenseId,
    })
    const remainingItems = await t.run(async (ctx) =>
      ctx.db.query('expenseItems').collect(),
    )
    expect(remainingItems).toHaveLength(0)
  })

  it('enforces canonical ARUN26 singleton demo room, live progress summary, and atomic reset', async () => {
    const t = createBackendTest()

    const preSummary = await t.query(api.demo.getDemoSummary, {})
    expect(preSummary).toMatchObject({
      exists: false,
      code: 'ARUN26',
      name: 'Arunachal Pradesh Trip',
      totalTripSpendPaise: 241000,
      participantCount: 4,
      expenseCount: 3,
      remainingPaymentsCount: 3,
      settledPaise: 0,
      totalToSettlePaise: 87400,
      progressRatio: 0,
      isModified: false,
    })

    const demo1 = await t.mutation(api.demo.openArunachalDemoTrip, {})
    const demo2 = await t.mutation(api.demo.openArunachalDemoTrip, {})
    const demo3 = await t.mutation(api.demo.openArunachalDemoTrip, {})

    expect(demo1.code).toBe('ARUN26')
    expect(demo2.code).toBe('ARUN26')
    expect(demo3.code).toBe('ARUN26')
    expect(demo2.tripId).toBe(demo1.tripId)
    expect(demo3.tripId).toBe(demo1.tripId)

    const allTrips = await t.run(async (ctx) => ctx.db.query('trips').collect())
    expect(allTrips).toHaveLength(1)

    const ws = await t.query(api.trips.getTripWorkspace, {
      code: demo1.code,
      sessionToken: demo3.sessionToken,
    })
    expect(ws!.trip.isDemo).toBe(true)
    expect(ws!.dashboard.totalTripSpendPaise).toBe(241000)
    expect(ws!.dashboard.simplifiedTransfers).toHaveLength(3)
    assertNoSecretFields(ws)

    const aarav = ws!.participants.find((p) => p.name === 'Aarav')!
    const bhavya = ws!.participants.find((p) => p.name === 'Bhavya')!
    const charan = ws!.participants.find((p) => p.name === 'Charan')!
    const diya = ws!.participants.find((p) => p.name === 'Diya')!

    expect(ws!.trip.hostParticipantId).toBe(charan._id)
    expect(charan.role).toBe('host')
    expect(aarav.role).toBe('member')
    expect(bhavya.role).toBe('member')
    expect(diya.role).toBe('member')
    expect(bhavya.upiId).toBe('bhavya@kotak')
    expect(diya.upiId).toBe('diya@ybl')

    const rawMembers = await t.run(async (ctx) =>
      ctx.db
        .query('participants')
        .withIndex('by_trip', (q) => q.eq('tripId', demo1.tripId))
        .collect(),
    )
    expect(new Set(rawMembers.map((m) => m.passcodeSalt)).size).toBe(4)

    // Real salted PIN "1111" verification works inside ARUN26; wrong PINs reject
    await expectConvexErrorCode(
      t.action(api.auth.loginWithPin, {
        code: 'ARUN26',
        participantId: charan._id,
        pin: '9999',
      }),
      'INVALID_PIN',
    )
    await expectConvexErrorCode(
      t.action(api.auth.loginWithPin, {
        code: 'ARUN26',
        participantId: charan._id,
        pin: '1234',
      }),
      'INVALID_PIN',
    )
    const pinLogin = await t.action(api.auth.loginWithPin, {
      code: 'ARUN26',
      participantId: charan._id,
      pin: '1111',
    })
    expect(pinLogin.participant._id).toBe(charan._id)

    // UPI payout update inside ARUN26 enforces real PIN verification ("1111")
    await expectConvexErrorCode(
      t.action(api.participants.updateOwnUpiDetails, {
        code: 'ARUN26',
        sessionToken: pinLogin.sessionToken,
        upiId: 'charan@kotak',
      }),
      'PIN_REQUIRED',
    )
    await expectConvexErrorCode(
      t.action(api.participants.updateOwnUpiDetails, {
        code: 'ARUN26',
        sessionToken: pinLogin.sessionToken,
        pin: '9999',
        upiId: 'charan@kotak',
      }),
      'INVALID_PIN',
    )
    const upiUpdated = await t.action(api.participants.updateOwnUpiDetails, {
      code: 'ARUN26',
      sessionToken: pinLogin.sessionToken,
      pin: '1111',
      upiId: 'charan@kotak',
    })
    expect(upiUpdated.participant.upiId).toBe('charan@kotak')

    // Host (Charan) can reset another member's PIN -> member becomes unclaimed
    const afterHostReset = await t.mutation(
      api.participants.hostResetParticipantPin,
      {
        code: 'ARUN26',
        sessionToken: pinLogin.sessionToken,
        targetParticipantId: diya._id,
      },
    )
    expect(afterHostReset.participant.isClaimed).toBe(false)

    const byName = new Map(
      ws!.participants.map((p) => [
        p.name,
        ws!.dashboard.balances.find((b) => b.participantId === p._id)!.netPaise,
      ]),
    )
    expect(byName.get('Aarav')).toBe(8800)
    expect(byName.get('Bhavya')).toBe(28800)
    expect(byName.get('Charan')).toBe(49800)
    expect(byName.get('Diya')).toBe(-87400)

    // Demo room allows switching perspective without PIN for claimed profiles
    const switched = await t.mutation(api.auth.switchDemoPerspective, {
      code: demo1.code,
      participantId: bhavya._id,
    })
    expect(switched.participant.name).toBe('Bhavya')

    // Host-reset member (Diya) can reclaim cleanly with a new PIN
    const reclaimedDiya = await t.mutation(
      api.participants.joinOrClaimParticipant,
      {
        code: 'ARUN26',
        name: 'Diya',
        pin: '5678',
      },
    )
    expect(reclaimedDiya.participantId).toBe(diya._id)

    // Partial ₹300 repayment updates getDemoSummary live
    await t.mutation(api.settlements.recordSettlement, {
      code: 'ARUN26',
      sessionToken: reclaimedDiya.sessionToken,
      fromParticipantId: diya._id,
      toParticipantId: charan._id,
      amountPaise: 30000,
      note: 'GPay',
    })

    const modifiedSummary = await t.query(api.demo.getDemoSummary, {})
    expect(modifiedSummary).toMatchObject({
      exists: true,
      code: 'ARUN26',
      totalTripSpendPaise: 241000,
      settledPaise: 30000,
      totalToSettlePaise: 87400,
      remainingPaymentsCount: 3,
      isModified: true,
    })
    expect(modifiedSummary.progressRatio).toBeGreaterThan(0.3)

    // Summary batch query keeps ARUN26 and filters out non-canonical legacy demo rooms
    await t.run(async (ctx) => {
      await ctx.db.insert('trips', {
        code: 'LEGACY',
        name: 'Legacy Demo',
        currency: 'INR',
        isDemo: true,
        createdAt: Date.now(),
      })
    })
    const summaries = await t.query(api.trips.getTripsSummaryByCodes, {
      codes: ['ARUN26', 'LEGACY', 'MISSING'],
    })
    expect(summaries).toHaveLength(1)
    expect(summaries[0]).toMatchObject({
      code: 'ARUN26',
      participantCount: 4,
      totalTripSpendPaise: 241000,
      remainingTransfersCount: 3,
      settledPaise: 30000,
      totalToSettlePaise: 87400,
      isDemo: true,
    })

    // Atomic reset restores pristine ledger and issues a fresh working session token
    const resetRes = await t.mutation(api.demo.resetArunachalDemoTrip, {})
    expect(resetRes.code).toBe('ARUN26')
    expect(resetRes.tripId).toBe(demo1.tripId)

    const restoredSummary = await t.query(api.demo.getDemoSummary, {})
    expect(restoredSummary).toMatchObject({
      exists: true,
      code: 'ARUN26',
      name: 'Arunachal Pradesh Trip',
      totalTripSpendPaise: 241000,
      participantCount: 4,
      expenseCount: 3,
      remainingPaymentsCount: 3,
      settledPaise: 0,
      totalToSettlePaise: 87400,
      progressRatio: 0,
      isModified: false,
    })

    const wsAfterReset = await t.query(api.trips.getTripWorkspace, {
      code: 'ARUN26',
      sessionToken: resetRes.sessionToken,
    })
    expect(wsAfterReset!.currentParticipant?.name).toBe('Charan')
    expect(wsAfterReset!.currentParticipant?.role).toBe('host')
    expect(wsAfterReset!.trip.hostParticipantId).toBe(
      wsAfterReset!.currentParticipant?._id,
    )
    expect(wsAfterReset!.settlements).toHaveLength(0)
    expect(wsAfterReset!.expenses).toHaveLength(3)
    expect(wsAfterReset!.participants).toHaveLength(4)
    expect(wsAfterReset!.participants.every((p) => p.isClaimed)).toBe(true)
    const diyaAfterReset = wsAfterReset!.participants.find(
      (p) => p.name === 'Diya',
    )!
    const diyaLoginAfterReset = await t.action(api.auth.loginWithPin, {
      code: 'ARUN26',
      participantId: diyaAfterReset._id,
      pin: '1111',
    })
    expect(diyaLoginAfterReset.participant.name).toBe('Diya')
  })

  it('enforces settlement authorization, cross-room isolation, and repayment guards', async () => {
    const t = createBackendTest()

    const roomA = await t.mutation(api.trips.createTrip, {
      name: 'Room A',
      hostName: 'Aarav',
      pin: '1111',
    })
    const bhavyaA = await t.mutation(api.participants.joinOrClaimParticipant, {
      code: roomA.code,
      name: 'Bhavya',
      pin: '2222',
    })

    const roomB = await t.mutation(api.trips.createTrip, {
      name: 'Room B',
      hostName: 'Charan',
      pin: '3333',
    })
    const diyaB = await t.mutation(api.participants.joinOrClaimParticipant, {
      code: roomB.code,
      name: 'Diya',
      pin: '4444',
    })

    await t.mutation(api.expenses.createExpense, {
      code: roomA.code,
      sessionToken: roomA.sessionToken,
      title: 'Room A Lunch',
      paidById: roomA.participantId,
      splitMode: 'equal',
      expenseDate: '2026-12-10',
      amountPaise: 40000,
    })

    await t.mutation(api.expenses.createExpense, {
      code: roomB.code,
      sessionToken: roomB.sessionToken,
      title: 'Room B Taxi',
      paidById: roomB.participantId,
      splitMode: 'equal',
      expenseDate: '2026-12-10',
      amountPaise: 60000,
    })

    // Unauthenticated / invalid token cannot record settlement
    await expectConvexErrorCode(
      t.mutation(api.settlements.recordSettlement, {
        code: roomA.code,
        sessionToken: 'invalid-token',
        fromParticipantId: bhavyaA.participantId,
        toParticipantId: roomA.participantId,
        amountPaise: 10000,
      }),
      'UNAUTHORIZED',
    )

    // Cross-room session token from Room B cannot record settlement in Room A
    await expectConvexErrorCode(
      t.mutation(api.settlements.recordSettlement, {
        code: roomA.code,
        sessionToken: roomB.sessionToken,
        fromParticipantId: bhavyaA.participantId,
        toParticipantId: roomA.participantId,
        amountPaise: 10000,
      }),
      'UNAUTHORIZED',
    )

    // Self-settlement is rejected
    await expectConvexErrorCode(
      t.mutation(api.settlements.recordSettlement, {
        code: roomA.code,
        sessionToken: bhavyaA.sessionToken,
        fromParticipantId: bhavyaA.participantId,
        toParticipantId: bhavyaA.participantId,
        amountPaise: 10000,
      }),
      'INVALID_SETTLEMENT',
    )

    // Cross-room participant IDs inside Room A are rejected
    await expectConvexErrorCode(
      t.mutation(api.settlements.recordSettlement, {
        code: roomA.code,
        sessionToken: roomA.sessionToken,
        fromParticipantId: diyaB.participantId,
        toParticipantId: roomA.participantId,
        amountPaise: 10000,
      }),
      'PARTICIPANT_NOT_FOUND',
    )

    // Valid Room A settlement succeeds
    const roomASettlement = await t.mutation(api.settlements.recordSettlement, {
      code: roomA.code,
      sessionToken: bhavyaA.sessionToken,
      fromParticipantId: bhavyaA.participantId,
      toParticipantId: roomA.participantId,
      amountPaise: 20000,
      note: 'GPay',
    })

    // Room B host cannot delete Room A's settlement
    await expectConvexErrorCode(
      t.mutation(api.settlements.deleteSettlement, {
        code: roomB.code,
        sessionToken: roomB.sessionToken,
        settlementId: roomASettlement.settlementId,
      }),
      'SETTLEMENT_NOT_FOUND',
    )

    await expectConvexErrorCode(
      t.mutation(api.settlements.deleteSettlement, {
        code: roomA.code,
        sessionToken: roomB.sessionToken,
        settlementId: roomASettlement.settlementId,
      }),
      'UNAUTHORIZED',
    )

    // Data-scope: Room B workspace never exposes Room A settlements
    const wsA = await t.query(api.trips.getTripWorkspace, { code: roomA.code })
    const wsB = await t.query(api.trips.getTripWorkspace, { code: roomB.code })
    expect(wsA!.settlements).toHaveLength(1)
    expect(wsA!.dashboard.simplifiedTransfers).toHaveLength(0)
    expect(wsB!.settlements).toHaveLength(0)
    expect(wsB!.dashboard.simplifiedTransfers).toEqual([
      {
        fromParticipantId: diyaB.participantId,
        toParticipantId: roomB.participantId,
        amountPaise: 30000,
      },
    ])
  })

  it('normalizes pasted upi:// links and stress-tests 12-friend 15-item GST + ₹9,99,999.99 ledger invariants', async () => {
    const t = createBackendTest()

    const host = await t.mutation(api.trips.createTrip, {
      name: 'Spiti 12-Friend Expedition',
      hostName: 'Shubam Basavaraj Rachappanavar',
      pin: '1234',
      upiId: 'upi://pay?pa=naksh@kotak&pn=Naksh&cu=INR',
    })

    const addedIds = [host.participantId]
    for (let i = 2; i <= 12; i += 1) {
      const friend = await t.mutation(api.participants.addManualParticipant, {
        code: host.code,
        sessionToken: host.sessionToken,
        name: `Traveler ${String(i)}`,
        upiId: i % 2 === 0 ? `98765432${String(10 + i).slice(-2)}@ybl` : `t${String(i)}@oksbi`,
      })
      addedIds.push(friend.participant._id)
    }

    const wsInitial = await t.query(api.trips.getTripWorkspace, {
      code: host.code,
      sessionToken: host.sessionToken,
    })
    expect(wsInitial!.participants).toHaveLength(12)
    expect(wsInitial!.participants[0]?.upiId).toBe('naksh@kotak')

    // 15 mixed-GST dish bill with proportional surcharge
    const gstBpsPool = [0, 250, 500, 1200, 1800, 2800]
    const items = Array.from({ length: 15 }, (_, idx) => ({
      name: `Dish ${String(idx + 1)}`,
      basePaise: 10000 + idx * 1333,
      gstBps: gstBpsPool[idx % gstBpsPool.length]!,
      assignedParticipantIds: addedIds.slice(0, (idx % 12) + 1),
    }))

    await t.mutation(api.expenses.createExpense, {
      code: host.code,
      sessionToken: host.sessionToken,
      title: 'Grand Feast (15 items)',
      paidById: host.participantId,
      splitMode: 'itemized',
      expenseDate: '2026-12-12',
      adjustmentPaise: 25050,
      items,
    })

    // High-value ₹9,99,999.99 equal bill paid by friend #2
    const megaExp = await t.mutation(api.expenses.createExpense, {
      code: host.code,
      sessionToken: host.sessionToken,
      title: 'Charter Flight',
      paidById: addedIds[1]!,
      splitMode: 'equal',
      expenseDate: '2026-12-12',
      amountPaise: 99999999,
    })

    const wsMid = await t.query(api.trips.getTripWorkspace, {
      code: host.code,
      sessionToken: host.sessionToken,
    })
    const sumNetMid = wsMid!.dashboard.balances.reduce(
      (acc, b) => acc + b.netPaise,
      0,
    )
    expect(sumNetMid).toBe(0)
    expect(wsMid!.dashboard.simplifiedTransfers.length).toBeLessThanOrEqual(11)

    // Partial repayment on first transfer
    const firstTransfer = wsMid!.dashboard.simplifiedTransfers[0]!
    const partialAmount = Math.floor(firstTransfer.amountPaise / 2)
    await t.mutation(api.settlements.recordSettlement, {
      code: host.code,
      sessionToken: host.sessionToken,
      fromParticipantId: firstTransfer.fromParticipantId as Id<'participants'>,
      toParticipantId: firstTransfer.toParticipantId as Id<'participants'>,
      amountPaise: partialAmount,
      note: 'Kotak NEFT',
    })

    // Retroactive downward edit of Charter Flight to ₹1,200.00 preserves sum(net) === 0
    await t.mutation(api.expenses.updateExpense, {
      code: host.code,
      sessionToken: host.sessionToken,
      expenseId: megaExp.expenseId,
      title: 'Charter Flight (refunded)',
      paidById: addedIds[1]!,
      splitMode: 'equal',
      expenseDate: '2026-12-12',
      amountPaise: 120000,
    })

    const wsFinal = await t.query(api.trips.getTripWorkspace, {
      code: host.code,
      sessionToken: host.sessionToken,
    })
    expect(
      wsFinal!.dashboard.balances.reduce((acc, b) => acc + b.netPaise, 0),
    ).toBe(0)
  })
})
