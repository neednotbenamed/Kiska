import { ConvexError } from 'convex/values'
import { classifyUpiHandle } from '../../shared/math'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import {
  generateRoomCodeCandidate,
  generateSessionToken,
  hashSessionToken,
  verifyPin,
} from './crypto'

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const PIN_MAX_FAILED_ATTEMPTS = 5
export const PIN_LOCKOUT_MS = 60 * 1000

const AVATAR_PALETTE = [
  '#141413',
  '#0F6E4A',
  '#B45309',
  '#C2412D',
  '#334155',
  '#1D4ED8',
  '#6D28D9',
  '#0E7490',
] as const

export interface SanitizedParticipant {
  _id: Id<'participants'>
  _creationTime: number
  tripId: Id<'trips'>
  name: string
  nameLower: string
  upiId?: string
  upiNumber?: string
  avatarColor: string
  isClaimed: boolean
  role: 'host' | 'member'
  createdAt: number
}

export function domainError(code: string, message: string): ConvexError<{
  code: string
  message: string
}> {
  return new ConvexError({ code, message })
}

export function normalizeName(raw: string): {
  name: string
  nameLower: string
} {
  const collapsed = raw.trim().replace(/\s+/g, ' ')
  if (collapsed.length === 0) {
    throw domainError('INVALID_NAME', 'Name cannot be empty')
  }
  if (collapsed.length > 60) {
    throw domainError('INVALID_NAME', 'Name must be 60 characters or fewer')
  }
  return {
    name: collapsed,
    nameLower: collapsed.toLowerCase(),
  }
}

export function normalizeTripTitle(raw: string): string {
  const collapsed = raw.trim().replace(/\s+/g, ' ')
  if (collapsed.length === 0) {
    throw domainError('INVALID_TITLE', 'Title cannot be empty')
  }
  if (collapsed.length > 80) {
    throw domainError('INVALID_TITLE', 'Title must be 80 characters or fewer')
  }
  return collapsed
}

export function normalizeRoomCode(raw: string): string {
  const normalized = raw.trim().toUpperCase()
  if (normalized.length === 0) {
    throw domainError('INVALID_ROOM_CODE', 'Room code cannot be empty')
  }
  return normalized
}

export function pickAvatarColor(index: number): string {
  return AVATAR_PALETTE[index % AVATAR_PALETTE.length] ?? '#141413'
}

/** Strips sensitive PIN hash, salt, and lockout counters from participant docs. */
export function sanitizeParticipant(
  participant: Doc<'participants'>,
): SanitizedParticipant {
  return {
    _id: participant._id,
    _creationTime: participant._creationTime,
    tripId: participant.tripId,
    name: participant.name,
    nameLower: participant.nameLower,
    upiId: participant.upiId,
    upiNumber: participant.upiNumber,
    avatarColor: participant.avatarColor,
    isClaimed: participant.isClaimed,
    role: participant.role,
    createdAt: participant.createdAt,
  }
}

/** Validates and routes optional UPI VPA or 8-10 digit UPI Number fields. */
export function resolveUpiFields(input: {
  upiHandle?: string
  upiId?: string
  upiNumber?: string
}): { upiId?: string; upiNumber?: string } {
  if (input.upiHandle !== undefined) {
    const trimmed = input.upiHandle.trim()
    if (trimmed.length === 0) {
      return { upiId: undefined, upiNumber: undefined }
    }
    const classified = classifyUpiHandle(trimmed)
    if (classified.kind === 'invalid') {
      throw domainError('INVALID_UPI_HANDLE', classified.reason)
    }
    return classified.kind === 'vpa'
      ? { upiId: classified.normalized, upiNumber: undefined }
      : { upiId: undefined, upiNumber: classified.normalized }
  }

  let resolvedUpiId: string | undefined
  let resolvedUpiNumber: string | undefined

  if (input.upiId !== undefined && input.upiId.trim().length > 0) {
    const classified = classifyUpiHandle(input.upiId)
    if (classified.kind !== 'vpa') {
      throw domainError(
        'INVALID_UPI_HANDLE',
        'UPI ID must be a valid VPA like name@bank',
      )
    }
    resolvedUpiId = classified.normalized
  }

  if (input.upiNumber !== undefined && input.upiNumber.trim().length > 0) {
    const classified = classifyUpiHandle(input.upiNumber)
    if (classified.kind !== 'upi_number') {
      throw domainError(
        'INVALID_UPI_HANDLE',
        'UPI Number must be 8 to 10 digits',
      )
    }
    resolvedUpiNumber = classified.normalized
  }

  return { upiId: resolvedUpiId, upiNumber: resolvedUpiNumber }
}

export async function generateUniqueRoomCode(
  ctx: QueryCtx | MutationCtx,
): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const candidate = generateRoomCodeCandidate()
    const existing = await ctx.db
      .query('trips')
      .withIndex('by_code', (q) => q.eq('code', candidate))
      .unique()
    if (!existing) {
      return candidate
    }
  }
  throw domainError(
    'CODE_GENERATION_FAILED',
    'Could not allocate a unique room code',
  )
}

export async function requireTripByCode(
  ctx: QueryCtx | MutationCtx,
  rawCode: string,
): Promise<Doc<'trips'>> {
  const code = normalizeRoomCode(rawCode)
  const trip = await ctx.db
    .query('trips')
    .withIndex('by_code', (q) => q.eq('code', code))
    .unique()
  if (!trip) {
    throw domainError('TRIP_NOT_FOUND', `Room "${code}" does not exist`)
  }
  return trip
}

export async function resolveSession(
  ctx: QueryCtx | MutationCtx,
  sessionToken: string | undefined,
  expectedTripId?: Id<'trips'>,
  nowMs?: number,
): Promise<{
  session: Doc<'sessions'>
  participant: Doc<'participants'>
} | null> {
  if (!sessionToken || sessionToken.trim().length === 0) {
    return null
  }
  const tokenHash = await hashSessionToken(sessionToken.trim())
  const session = await ctx.db
    .query('sessions')
    .withIndex('by_tokenHash', (q) => q.eq('tokenHash', tokenHash))
    .unique()
  if (!session) {
    return null
  }
  if (expectedTripId !== undefined && session.tripId !== expectedTripId) {
    return null
  }
  if (nowMs !== undefined && session.expiresAt <= nowMs) {
    return null
  }

  const participant = await ctx.db.get(session.participantId)
  if (!participant || participant.tripId !== session.tripId || !participant.isClaimed) {
    return null
  }

  return { session, participant }
}

export async function requireSession(
  ctx: MutationCtx,
  sessionToken: string | undefined,
  expectedTripId: Id<'trips'>,
): Promise<{
  session: Doc<'sessions'>
  participant: Doc<'participants'>
}> {
  const resolved = await resolveSession(
    ctx,
    sessionToken,
    expectedTripId,
    Date.now(),
  )
  if (!resolved) {
    throw domainError('UNAUTHORIZED', 'Valid room session required')
  }
  return resolved
}

export async function createSessionForParticipant(
  ctx: MutationCtx,
  tripId: Id<'trips'>,
  participantId: Id<'participants'>,
  now: number,
): Promise<string> {
  const { rawToken, tokenHash } = await generateSessionToken()
  await ctx.db.insert('sessions', {
    tokenHash,
    tripId,
    participantId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_MS,
  })
  return rawToken
}

export async function revokeParticipantSessions(
  ctx: MutationCtx,
  participantId: Id<'participants'>,
): Promise<void> {
  const sessions = await ctx.db
    .query('sessions')
    .withIndex('by_participant', (q) => q.eq('participantId', participantId))
    .collect()
  await Promise.all(sessions.map((s) => ctx.db.delete(s._id)))
}

/**
 * Verifies a participant's PIN with brute-force lockout protection
 * (5 consecutive failures lock verification for 60 seconds).
 * Returns a result object instead of throwing so the caller mutation commits
 * failed attempt counters before the outer action surfaces the error.
 */
export async function verifyParticipantPinWithLockout(
  ctx: MutationCtx,
  participant: Doc<'participants'>,
  pin: string,
  now: number,
): Promise<{ ok: true } | { ok: false; code: string; message: string }> {
  if (
    participant.pinLockedUntil !== undefined &&
    participant.pinLockedUntil > now
  ) {
    const retryAfterSec = Math.ceil((participant.pinLockedUntil - now) / 1000)
    return {
      ok: false,
      code: 'PIN_LOCKED',
      message: `Too many failed PIN attempts. Try again in ${String(retryAfterSec)}s`,
    }
  }

  if (!participant.passcodeHash || !participant.passcodeSalt) {
    return {
      ok: false,
      code: 'UNCLAIMED_PARTICIPANT',
      message: 'This profile has not been claimed with a PIN yet',
    }
  }

  const matched = await verifyPin(
    pin,
    participant.passcodeHash,
    participant.passcodeSalt,
  )

  if (!matched) {
    const nextAttempts = participant.failedPinAttempts + 1
    if (nextAttempts >= PIN_MAX_FAILED_ATTEMPTS) {
      await ctx.db.patch(participant._id, {
        failedPinAttempts: nextAttempts,
        pinLockedUntil: now + PIN_LOCKOUT_MS,
      })
      return {
        ok: false,
        code: 'PIN_LOCKED',
        message: 'Too many failed PIN attempts. PIN verification locked for 60s',
      }
    }

    await ctx.db.patch(participant._id, {
      failedPinAttempts: nextAttempts,
    })
    return {
      ok: false,
      code: 'INVALID_PIN',
      message: 'Incorrect 4-digit PIN',
    }
  }

  if (
    participant.failedPinAttempts > 0 ||
    participant.pinLockedUntil !== undefined
  ) {
    await ctx.db.patch(participant._id, {
      failedPinAttempts: 0,
      pinLockedUntil: undefined,
    })
  }

  return { ok: true }
}
