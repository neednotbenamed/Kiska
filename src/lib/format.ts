import { ConvexError } from 'convex/values'

/** Strips non-alphanumeric characters and uppercases a room key input. */
export function normalizeRoomKeyInput(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6)
}

/** Formats a 6-character room code as XXX-XXX for crisp visual scanning. */
export function formatRoomKey(code: string): string {
  const clean = normalizeRoomKeyInput(code)
  if (clean.length <= 3) return clean
  return `${clean.slice(0, 3)}-${clean.slice(3)}`
}

/** Returns today's local date formatted as YYYY-MM-DD. */
export function todayIsoDate(): string {
  const now = new Date()
  const year = String(now.getFullYear())
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Formats YYYY-MM-DD into a compact editorial date like "14 Nov". */
export function formatShortDate(isoDate: string): string {
  const parts = isoDate.split('-')
  if (parts.length !== 3) return isoDate
  const year = Number.parseInt(parts[0] ?? '2026', 10)
  const month = Number.parseInt(parts[1] ?? '1', 10) - 1
  const day = Number.parseInt(parts[2] ?? '1', 10)
  const date = new Date(year, month, day)
  if (Number.isNaN(date.getTime())) return isoDate
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
  }).format(date)
}

/** Formats an epoch millisecond timestamp into compact date + time (e.g. "13 Dec, 10:15 am"). */
export function formatTimestamp(epochMs: number): string {
  const date = new Date(epochMs)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

/** Converts integer paise to clean decimal rupee string without symbol (e.g. "400" or "133.33"). */
export function paiseToInputString(paise: number): string {
  const whole = Math.floor(paise / 100)
  const rem = paise % 100
  if (rem === 0) return String(whole)
  return `${String(whole)}.${String(rem).padStart(2, '0')}`
}

/** Extracts user-friendly error message from ConvexError or standard Error. */
export function extractErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (err instanceof ConvexError) {
    const data = err.data as { message?: string } | string
    if (typeof data === 'object' && data !== null && typeof data.message === 'string') {
      return data.message
    }
    if (typeof data === 'string') return data
  }
  if (err instanceof Error && err.message.trim().length > 0) {
    // Strip Convex server wrapper prefix if present
    const cleaned = err.message
      .replace(/^\[CONVEX [^\]]+\]\s*/g, '')
      .replace(/^Uncaught ConvexError:\s*/g, '')
      .replace(/^Server Error\s*/g, '')
      .trim()
    return cleaned || fallback
  }
  return fallback
}

/** Extracts structured error code from ConvexError when present. */
export function extractErrorCode(err: unknown): string | undefined {
  if (err instanceof ConvexError) {
    const data = err.data as { code?: string } | null
    if (typeof data === 'object' && data !== null && typeof data.code === 'string') {
      return data.code
    }
  }
  return undefined
}
