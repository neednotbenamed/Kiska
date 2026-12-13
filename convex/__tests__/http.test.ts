// @vitest-environment edge-runtime
import { describe, expect, it } from 'vitest'
import { api } from '../_generated/api'
import { assertNoSecretFields, createBackendTest } from '../../tests/convexHelpers'

describe('Convex REST HTTP API (/api/trips)', () => {
  it('supports room creation, public reads, bearer-authenticated writes, and proper error codes', async () => {
    const t = createBackendTest()

    // CORS preflight
    const preflight = await t.fetch('/api/trips', { method: 'OPTIONS' })
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('Access-Control-Allow-Origin')).toBe('*')

    // POST /api/trips rejects bare prefix / UPI number without @handle -> 400
    const badUpiRes = await t.fetch('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bad UPI',
        hostName: 'Aarav',
        pin: '1234',
        upiId: '9876543210',
      }),
    })
    expect(badUpiRes.status).toBe(400)

    // POST /api/trips -> 201
    const createRes = await t.fetch('/api/trips', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Ladakh Ride',
        hostName: 'Aarav',
        pin: '1234',
        upiId: 'aarav@okaxis',
      }),
    })
    expect(createRes.status).toBe(201)
    const created = (await createRes.json()) as {
      tripId: string
      code: string
      participantId: string
      sessionToken: string
    }
    expect(created.code).toHaveLength(6)

    // Add second friend so we can split & settle via HTTP
    const bhavya = await t.mutation(api.participants.joinOrClaimParticipant, {
      code: created.code,
      name: 'Bhavya',
      pin: '5678',
    })

    // GET /api/trips/:code -> 200 sanitized
    const roomRes = await t.fetch(`/api/trips/${created.code}`, {
      method: 'GET',
    })
    expect(roomRes.status).toBe(200)
    const roomJson = (await roomRes.json()) as { participants: unknown[] }
    expect(roomJson.participants).toHaveLength(2)
    assertNoSecretFields(roomJson)

    // Missing room -> 404
    const missingRes = await t.fetch('/api/trips/XXXXXX', { method: 'GET' })
    expect(missingRes.status).toBe(404)

    // POST /api/trips/:code/expenses without Bearer token -> 401
    const unauthExpenseRes = await t.fetch(
      `/api/trips/${created.code}/expenses`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Fuel',
          paidById: created.participantId,
          splitMode: 'equal',
          expenseDate: '2026-12-05',
          amountPaise: 50000,
        }),
      },
    )
    expect(unauthExpenseRes.status).toBe(401)

    // POST /api/trips/:code/expenses with Bearer token -> 201
    const expRes = await t.fetch(`/api/trips/${created.code}/expenses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${created.sessionToken}`,
      },
      body: JSON.stringify({
        title: 'Fuel',
        paidById: created.participantId,
        splitMode: 'equal',
        expenseDate: '2026-12-05',
        amountPaise: 50000,
      }),
    })
    expect(expRes.status).toBe(201)

    // GET /api/trips/:code/expenses -> 200
    const listExpRes = await t.fetch(`/api/trips/${created.code}/expenses`, {
      method: 'GET',
    })
    expect(listExpRes.status).toBe(200)
    const listExpJson = (await listExpRes.json()) as { expenses: unknown[] }
    expect(listExpJson.expenses).toHaveLength(1)

    // GET /api/trips/:code/dashboard -> 200
    const dashRes = await t.fetch(`/api/trips/${created.code}/dashboard`, {
      method: 'GET',
    })
    expect(dashRes.status).toBe(200)
    const dashJson = (await dashRes.json()) as {
      dashboard: {
        totalTripSpendPaise: number
        simplifiedTransfers: Array<{ amountPaise: number }>
      }
    }
    expect(dashJson.dashboard.totalTripSpendPaise).toBe(50000)
    expect(dashJson.dashboard.simplifiedTransfers[0]?.amountPaise).toBe(25000)

    // Overpayment via POST /api/trips/:code/settlements -> 400
    const badSettleRes = await t.fetch(
      `/api/trips/${created.code}/settlements`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${bhavya.sessionToken}`,
        },
        body: JSON.stringify({
          fromParticipantId: bhavya.participantId,
          toParticipantId: created.participantId,
          amountPaise: 99999,
        }),
      },
    )
    expect(badSettleRes.status).toBe(400)

    // Valid settlement -> 201
    const settleRes = await t.fetch(`/api/trips/${created.code}/settlements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${bhavya.sessionToken}`,
      },
      body: JSON.stringify({
        fromParticipantId: bhavya.participantId,
        toParticipantId: created.participantId,
        amountPaise: 25000,
      }),
    })
    expect(settleRes.status).toBe(201)

    // GET /api/trips/:code/settlements -> 200
    const listSettleRes = await t.fetch(
      `/api/trips/${created.code}/settlements`,
      { method: 'GET' },
    )
    expect(listSettleRes.status).toBe(200)
    const listSettleJson = (await listSettleRes.json()) as {
      settlements: unknown[]
    }
    expect(listSettleJson.settlements).toHaveLength(1)
  })
})
