// @vitest-environment edge-runtime
import { ConvexError } from 'convex/values'
import { describe, expect, it } from 'vitest'
import { api } from '../_generated/api'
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

describe('Convex auth, PIN lockout, claiming, UPI & participant guards', () => {
  it('creates a trip with unique 6-char code and strips sensitive participant fields', async () => {
    const t = createBackendTest()
    const created = await t.mutation(api.trips.createTrip, {
      name: 'Spiti Valley',
      hostName: 'Aarav',
      pin: '1234',
      upiId: 'aarav@okicici',
    })

    expect(created.code).toMatch(/^[A-HJ-KM-NP-Z2-9]{6}$/)
    expect(created.sessionToken).toHaveLength(64)

    const workspace = await t.query(api.trips.getTripWorkspace, {
      code: created.code,
      sessionToken: created.sessionToken,
    })

    expect(workspace).not.toBeNull()
    expect(workspace!.participants).toHaveLength(1)
    expect(workspace!.participants[0]?.name).toBe('Aarav')
    expect(workspace!.participants[0]?.upiId).toBe('aarav@okicici')
    expect(workspace!.currentParticipant?._id).toBe(created.participantId)
    assertNoSecretFields(workspace)

    const publicInfo = await t.query(api.trips.getTripPublicInfo, {
      code: created.code,
    })
    assertNoSecretFields(publicInfo)
  })

  it('enforces 5-attempt PIN lockout and supports host reset + case-insensitive reclaim', async () => {
    const t = createBackendTest()
    const host = await t.mutation(api.trips.createTrip, {
      name: 'Goa Weekend',
      hostName: 'Aarav',
      pin: '1111',
    })

    const bhavya = await t.mutation(api.participants.joinOrClaimParticipant, {
      code: host.code,
      name: 'Bhavya',
      pin: '2222',
      upiId: '9876543210@ybl',
    })
    expect(bhavya.participant.upiId).toBe('9876543210@ybl')
    assertNoSecretFields(bhavya)

    // Joining with already-claimed name (case-insensitive) prompts PIN login
    await expectConvexErrorCode(
      t.mutation(api.participants.joinOrClaimParticipant, {
        code: host.code,
        name: '  bHaVyA  ',
        pin: '9999',
      }),
      'ALREADY_CLAIMED',
    )

    // 4 wrong PIN attempts -> INVALID_PIN, 5th -> PIN_LOCKED
    for (let i = 0; i < 4; i += 1) {
      await expectConvexErrorCode(
        t.action(api.auth.loginWithPin, {
          code: host.code,
          participantId: bhavya.participantId,
          pin: '0000',
        }),
        'INVALID_PIN',
      )
    }
    await expectConvexErrorCode(
      t.action(api.auth.loginWithPin, {
        code: host.code,
        participantId: bhavya.participantId,
        pin: '0000',
      }),
      'PIN_LOCKED',
    )

    // Even the correct PIN is blocked while locked
    await expectConvexErrorCode(
      t.action(api.auth.loginWithPin, {
        code: host.code,
        participantId: bhavya.participantId,
        pin: '2222',
      }),
      'PIN_LOCKED',
    )

    // Add a bill paid by Bhavya so we verify balances survive host reset
    await t.mutation(api.expenses.createExpense, {
      code: host.code,
      sessionToken: host.sessionToken,
      title: 'Ferry Tickets',
      paidById: bhavya.participantId,
      splitMode: 'equal',
      expenseDate: '2026-12-01',
      amountPaise: 20000,
    })

    // Non-host cannot reset another member's PIN
    await expectConvexErrorCode(
      t.mutation(api.participants.hostResetParticipantPin, {
        code: host.code,
        sessionToken: bhavya.sessionToken,
        targetParticipantId: host.participantId,
      }),
      'HOST_ONLY',
    )

    // Host resets Bhavya's PIN -> clears lockout & revokes Bhavya's sessions
    await t.mutation(api.participants.hostResetParticipantPin, {
      code: host.code,
      sessionToken: host.sessionToken,
      targetParticipantId: bhavya.participantId,
    })

    const sessionAfterReset = await t.query(api.auth.getCurrentSession, {
      code: host.code,
      sessionToken: bhavya.sessionToken,
    })
    expect(sessionAfterReset).toBeNull()

    // Bhavya reclaims cleanly with a new PIN and keeps historical expense balance
    const reclaimed = await t.mutation(
      api.participants.joinOrClaimParticipant,
      {
        code: host.code,
        name: 'bhavya',
        pin: '5678',
      },
    )
    expect(reclaimed.participantId).toBe(bhavya.participantId)

    // Positive PIN login with the new PIN succeeds and issues a session
    const loggedIn = await t.action(api.auth.loginWithPin, {
      code: host.code,
      participantId: bhavya.participantId,
      pin: '5678',
    })
    expect(loggedIn.participant._id).toBe(bhavya.participantId)
    assertNoSecretFields(loggedIn)

    const ws = await t.query(api.trips.getTripWorkspace, {
      code: host.code,
      sessionToken: reclaimed.sessionToken,
    })
    const bhavyaBal = ws!.dashboard.balances.find(
      (b) => b.participantId === bhavya.participantId,
    )
    expect(bhavyaBal?.netPaise).toBe(10000)

    // Non-demo room forbids passwordless perspective switching
    await expectConvexErrorCode(
      t.mutation(api.auth.switchDemoPerspective, {
        code: host.code,
        participantId: host.participantId,
      }),
      'FORBIDDEN',
    )
  })

  it('preserves past expense snapshots on mid-trip manual add, protects UPI edits with PIN, and blocks deleting referenced friends', async () => {
    const t = createBackendTest()
    const host = await t.mutation(api.trips.createTrip, {
      name: 'Coorg',
      hostName: 'Aarav',
      pin: '1234',
    })
    const charan = await t.mutation(api.participants.joinOrClaimParticipant, {
      code: host.code,
      name: 'Charan',
      pin: '4321',
    })

    await t.mutation(api.expenses.createExpense, {
      code: host.code,
      sessionToken: host.sessionToken,
      title: 'Coffee Estate Entry',
      paidById: host.participantId,
      splitMode: 'equal',
      expenseDate: '2026-12-02',
      amountPaise: 10000,
    })

    // Add unclaimed friend Diya mid-trip
    const diya = await t.mutation(api.participants.addManualParticipant, {
      code: host.code,
      sessionToken: host.sessionToken,
      name: 'Diya',
      upiId: '9988776655@ybl',
    })
    expect(diya.participant.isClaimed).toBe(false)
    expect(diya.participant.upiId).toBe('9988776655@ybl')

    // Reject bare numbers and prefixes without @handle across all mutations & actions
    await expectConvexErrorCode(
      t.mutation(api.trips.createTrip, {
        name: 'Bad UPI Room',
        hostName: 'Host',
        pin: '1234',
        upiId: '9876543210',
      }),
      'INVALID_UPI_HANDLE',
    )
    await expectConvexErrorCode(
      t.mutation(api.participants.joinOrClaimParticipant, {
        code: host.code,
        name: 'Incomplete',
        pin: '1234',
        upiId: 'naksh',
      }),
      'INVALID_UPI_HANDLE',
    )
    await expectConvexErrorCode(
      t.mutation(api.participants.addManualParticipant, {
        code: host.code,
        sessionToken: host.sessionToken,
        name: 'Incomplete',
        upiId: '9876543210',
      }),
      'INVALID_UPI_HANDLE',
    )
    await expectConvexErrorCode(
      t.action(api.participants.updateOwnUpiDetails, {
        code: host.code,
        sessionToken: charan.sessionToken,
        pin: '4321',
        upiId: 'charan',
      }),
      'INVALID_UPI_HANDLE',
    )

    // Add unreferenced friend Esha
    const esha = await t.mutation(api.participants.addManualParticipant, {
      code: host.code,
      sessionToken: host.sessionToken,
      name: 'Esha',
    })

    // Past expense snapshot still only includes Aarav and Charan (5000 each)
    const ws = await t.query(api.trips.getTripWorkspace, { code: host.code })
    expect(ws!.expenses[0]?.participantIds).toEqual([
      host.participantId,
      charan.participantId,
    ])
    const diyaBal = ws!.dashboard.balances.find(
      (b) => b.participantId === diya.participant._id,
    )
    expect(diyaBal?.actualSharePaise).toBe(0)

    // UPI update requires valid PIN in non-demo rooms
    await expectConvexErrorCode(
      t.action(api.participants.updateOwnUpiDetails, {
        code: host.code,
        sessionToken: charan.sessionToken,
        upiId: 'charan@ybl',
      }),
      'PIN_REQUIRED',
    )
    await expectConvexErrorCode(
      t.action(api.participants.updateOwnUpiDetails, {
        code: host.code,
        sessionToken: charan.sessionToken,
        pin: '9999',
        upiId: 'charan@ybl',
      }),
      'INVALID_PIN',
    )
    const updatedUpi = await t.action(api.participants.updateOwnUpiDetails, {
      code: host.code,
      sessionToken: charan.sessionToken,
      pin: '4321',
      upiId: 'charan@ybl',
    })
    expect(updatedUpi.participant.upiId).toBe('charan@ybl')

    // Deleting referenced Charan is blocked; deleting unreferenced Esha succeeds
    await expectConvexErrorCode(
      t.mutation(api.participants.deleteParticipant, {
        code: host.code,
        sessionToken: host.sessionToken,
        targetParticipantId: charan.participantId,
      }),
      'PARTICIPANT_IN_USE',
    )

    await t.mutation(api.participants.deleteParticipant, {
      code: host.code,
      sessionToken: host.sessionToken,
      targetParticipantId: esha.participant._id,
    })

    const wsAfterDelete = await t.query(api.trips.getTripWorkspace, {
      code: host.code,
    })
    expect(
      wsAfterDelete!.participants.some(
        (p) => p._id === esha.participant._id,
      ),
    ).toBe(false)
  })
})
