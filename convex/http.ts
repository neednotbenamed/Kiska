import { httpRouter } from 'convex/server'
import { ConvexError } from 'convex/values'
import { MathValidationError } from '../shared/math'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { httpAction } from './_generated/server'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
} as const

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...CORS_HEADERS,
    },
  })
}

function mapErrorStatus(code: string): number {
  switch (code) {
    case 'UNAUTHORIZED':
    case 'INVALID_SESSION':
      return 401
    case 'FORBIDDEN':
    case 'PIN_LOCKED':
    case 'INVALID_PIN':
    case 'HOST_ONLY':
    case 'PIN_REQUIRED':
      return 403
    case 'TRIP_NOT_FOUND':
    case 'PARTICIPANT_NOT_FOUND':
    case 'EXPENSE_NOT_FOUND':
    case 'SETTLEMENT_NOT_FOUND':
    case 'NOT_FOUND':
      return 404
    default:
      return 400
  }
}

function handleError(err: unknown): Response {
  if (err instanceof ConvexError) {
    const data = err.data as { code?: string; message?: string } | string
    if (typeof data === 'object' && data !== null) {
      const code = data.code ?? 'BAD_REQUEST'
      const message = data.message ?? 'Request failed'
      return jsonResponse({ error: message, code }, mapErrorStatus(code))
    }
    return jsonResponse({ error: String(data), code: 'BAD_REQUEST' }, 400)
  }

  if (err instanceof MathValidationError) {
    return jsonResponse(
      { error: err.message, code: err.code },
      mapErrorStatus(err.code),
    )
  }

  const message = err instanceof Error ? err.message : 'Unexpected server error'
  return jsonResponse({ error: message, code: 'BAD_REQUEST' }, 400)
}

async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = await request.json()
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new ConvexError({
        code: 'INVALID_JSON',
        message: 'Request body must be a JSON object',
      })
    }
    return parsed as Record<string, unknown>
  } catch (err) {
    if (err instanceof ConvexError) throw err
    throw new ConvexError({
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body',
    })
  }
}

function extractBearerToken(request: Request): string {
  const header = request.headers.get('Authorization')
  if (!header) {
    throw new ConvexError({
      code: 'UNAUTHORIZED',
      message: 'Missing Authorization: Bearer <token> header',
    })
  }
  const match = /^Bearer\s+(.+)$/i.exec(header.trim())
  if (!match || !match[1]) {
    throw new ConvexError({
      code: 'UNAUTHORIZED',
      message: 'Authorization header must use Bearer <token>',
    })
  }
  return match[1].trim()
}

function parseTripSegments(requestUrl: string): string[] {
  const pathname = new URL(requestUrl).pathname
  const prefix = '/api/trips/'
  if (!pathname.startsWith(prefix)) return []
  const tail = pathname.slice(prefix.length).replace(/\/+$/, '')
  return tail.length === 0 ? [] : tail.split('/')
}

const http = httpRouter()

const optionsHandler = httpAction(async () => {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
})

http.route({ path: '/api/trips', method: 'OPTIONS', handler: optionsHandler })
http.route({
  pathPrefix: '/api/trips/',
  method: 'OPTIONS',
  handler: optionsHandler,
})

http.route({
  path: '/api/trips',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    try {
      const body = await parseJsonBody(request)
      const result = await ctx.runMutation(api.trips.createTrip, {
        name: String(body.name ?? ''),
        hostName: String(body.hostName ?? ''),
        pin: String(body.pin ?? ''),
        upiHandle:
          typeof body.upiHandle === 'string' ? body.upiHandle : undefined,
        upiId: typeof body.upiId === 'string' ? body.upiId : undefined,
        upiNumber:
          typeof body.upiNumber === 'string' ? body.upiNumber : undefined,
      })
      return jsonResponse(result, 201)
    } catch (err) {
      return handleError(err)
    }
  }),
})

http.route({
  pathPrefix: '/api/trips/',
  method: 'GET',
  handler: httpAction(async (ctx, request) => {
    try {
      const segments = parseTripSegments(request.url)
      const code = segments[0]
      if (!code) {
        return jsonResponse(
          { error: 'Room code is required', code: 'NOT_FOUND' },
          404,
        )
      }

      if (segments.length === 1) {
        const info = await ctx.runQuery(api.trips.getTripPublicInfo, { code })
        if (!info) {
          return jsonResponse(
            { error: `Room "${code}" does not exist`, code: 'TRIP_NOT_FOUND' },
            404,
          )
        }
        return jsonResponse(
          { trip: info.trip, participants: info.participants },
          200,
        )
      }

      const workspace = await ctx.runQuery(api.trips.getTripWorkspace, { code })
      if (!workspace) {
        return jsonResponse(
          { error: `Room "${code}" does not exist`, code: 'TRIP_NOT_FOUND' },
          404,
        )
      }

      if (segments.length === 2 && segments[1] === 'dashboard') {
        return jsonResponse(
          {
            trip: workspace.trip,
            participants: workspace.participants,
            dashboard: workspace.dashboard,
          },
          200,
        )
      }

      if (segments.length === 2 && segments[1] === 'expenses') {
        return jsonResponse({ expenses: workspace.expenses }, 200)
      }

      if (segments.length === 2 && segments[1] === 'settlements') {
        return jsonResponse({ settlements: workspace.settlements }, 200)
      }

      return jsonResponse(
        { error: 'Route not found', code: 'NOT_FOUND' },
        404,
      )
    } catch (err) {
      return handleError(err)
    }
  }),
})

http.route({
  pathPrefix: '/api/trips/',
  method: 'POST',
  handler: httpAction(async (ctx, request) => {
    try {
      const segments = parseTripSegments(request.url)
      const code = segments[0]
      const resource = segments[1]
      if (!code || segments.length !== 2) {
        return jsonResponse(
          { error: 'Route not found', code: 'NOT_FOUND' },
          404,
        )
      }

      const sessionToken = extractBearerToken(request)
      const body = await parseJsonBody(request)

      if (resource === 'expenses') {
        const result = await ctx.runMutation(api.expenses.createExpense, {
          code,
          sessionToken,
          title: String(body.title ?? ''),
          paidById: String(body.paidById ?? '') as Id<'participants'>,
          splitMode: body.splitMode as 'equal' | 'subset' | 'itemized',
          expenseDate: String(body.expenseDate ?? ''),
          amountPaise:
            typeof body.amountPaise === 'number' ? body.amountPaise : undefined,
          participantIds: Array.isArray(body.participantIds)
            ? (body.participantIds as Id<'participants'>[])
            : undefined,
          items: Array.isArray(body.items)
            ? (body.items as Array<{
                name: string
                basePaise: number
                gstBps: number
                assignedParticipantIds: Id<'participants'>[]
              }>)
            : undefined,
          adjustmentPaise:
            typeof body.adjustmentPaise === 'number'
              ? body.adjustmentPaise
              : undefined,
        })
        return jsonResponse(result, 201)
      }

      if (resource === 'settlements') {
        const result = await ctx.runMutation(api.settlements.recordSettlement, {
          code,
          sessionToken,
          fromParticipantId: String(
            body.fromParticipantId ?? '',
          ) as Id<'participants'>,
          toParticipantId: String(
            body.toParticipantId ?? '',
          ) as Id<'participants'>,
          amountPaise:
            typeof body.amountPaise === 'number' ? body.amountPaise : -1,
          note: typeof body.note === 'string' ? body.note : undefined,
        })
        return jsonResponse(result, 201)
      }

      return jsonResponse(
        { error: 'Route not found', code: 'NOT_FOUND' },
        404,
      )
    } catch (err) {
      return handleError(err)
    }
  }),
})

export default http
