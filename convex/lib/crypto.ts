import { ConvexError } from 'convex/values'

const PIN_REGEX = /^\d{4}$/
// Unambiguous uppercase alphabet (omits 0, O, 1, I, L)
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const ROOM_CODE_LENGTH = 6
const PBKDF2_ITERATIONS = 50_000
const PBKDF2_KEY_BITS = 256

const textEncoder = new TextEncoder()

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(hex.length / 2))
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return bytes
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  }
  return diff === 0
}

/** Validates that a PIN is strictly 4 numeric digits. */
export function assertValidPinFormat(pin: string): string {
  if (!PIN_REGEX.test(pin)) {
    throw new ConvexError({
      code: 'INVALID_PIN_FORMAT',
      message: 'PIN must be exactly 4 digits',
    })
  }
  return pin
}

/** Hashes a 4-digit PIN using salted PBKDF2-SHA256 via Web Crypto. */
export async function hashPin(
  pin: string,
  saltHexOverride?: string,
): Promise<{ hashHex: string; saltHex: string }> {
  assertValidPinFormat(pin)

  const saltBytes: Uint8Array<ArrayBuffer> = saltHexOverride
    ? hexToBytes(saltHexOverride)
    : globalThis.crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)))
  const saltHex = saltHexOverride ?? bytesToHex(saltBytes)

  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    textEncoder.encode(pin),
    'PBKDF2',
    false,
    ['deriveBits'],
  )

  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    PBKDF2_KEY_BITS,
  )

  return {
    hashHex: bytesToHex(new Uint8Array(derivedBits)),
    saltHex,
  }
}

/** Verifies a 4-digit PIN against stored PBKDF2 hash and salt in constant time. */
export async function verifyPin(
  pin: string,
  expectedHashHex: string,
  saltHex: string,
): Promise<boolean> {
  assertValidPinFormat(pin)
  const { hashHex } = await hashPin(pin, saltHex)
  return timingSafeEqualHex(hashHex, expectedHashHex)
}

/** Computes a SHA-256 hex digest for a raw session token. */
export async function hashSessionToken(rawToken: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    textEncoder.encode(rawToken),
  )
  return bytesToHex(new Uint8Array(digest))
}

/** Generates a 32-byte random session token and its SHA-256 storage hash. */
export async function generateSessionToken(): Promise<{
  rawToken: string
  tokenHash: string
}> {
  const randomBytes = globalThis.crypto.getRandomValues(new Uint8Array(32))
  const rawToken = bytesToHex(randomBytes)
  const tokenHash = await hashSessionToken(rawToken)
  return { rawToken, tokenHash }
}

/** Generates a 6-character room code using rejection sampling (zero bias). */
export function generateRoomCodeCandidate(): string {
  const alphabetLen = ROOM_CODE_ALPHABET.length
  const maxUnbiased = 256 - (256 % alphabetLen)
  let code = ''

  while (code.length < ROOM_CODE_LENGTH) {
    const buf = globalThis.crypto.getRandomValues(new Uint8Array(16))
    for (const byte of buf) {
      if (byte >= maxUnbiased) continue
      code += ROOM_CODE_ALPHABET[byte % alphabetLen]
      if (code.length === ROOM_CODE_LENGTH) break
    }
  }

  return code
}
