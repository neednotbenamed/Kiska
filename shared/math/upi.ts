import { assertPositivePaise, MathValidationError } from './money'

export const UPI_EXTENSIONS = [
  'upi',
  'ybl',
  'oksbi',
  'okaxis',
  'okicici',
  'okhdfcbank',
  'ibl',
  'ptyes',
] as const

export type UpiExtension = (typeof UPI_EXTENSIONS)[number]

export type UpiHandleClassification =
  | { kind: 'vpa'; normalized: string }
  | { kind: 'upi_number'; normalized: string }
  | { kind: 'invalid'; reason: string }

export type ResolvedPayeeVpa =
  | { vpa: string; source: 'upi_id' }
  | { vpa: string; source: 'upi_number'; rawNumber: string }

export interface BuildUpiPaymentLinksParams {
  vpa: string
  payeeName: string
  amountPaise: number
  note?: string
}

export interface UpiPaymentLinks {
  payeeAddress: string
  amountFormatted: string
  universalUri: string
  fixedAmountUri: string
}

const VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$/
const UPI_NUMBER_REGEX = /^\d{8,10}$/
const MAX_NOTE_LENGTH = 50

function sanitizeAsciiText(value: string): string {
  // Strip non-printable or non-ASCII characters and collapse internal spacing
  return value
    .replace(/[^\x20-\x7E]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function formatPaiseDecimal(paise: number): string {
  const whole = Math.floor(paise / 100)
  const frac = paise % 100
  return `${String(whole)}.${String(frac).padStart(2, '0')}`
}

/**
 * Classifies a UPI identifier as a VPA (name@handle), bare UPI Number
 * (8-10 digits after stripping spaces, hyphens, and optional +91 prefix),
 * or invalid.
 */
export function classifyUpiHandle(input: string): UpiHandleClassification {
  if (typeof input !== 'string') {
    return { kind: 'invalid', reason: 'UPI handle must be a string' }
  }

  const trimmed = input.trim()
  if (trimmed.length === 0) {
    return { kind: 'invalid', reason: 'UPI handle cannot be empty' }
  }

  if (trimmed.includes('@')) {
    if (VPA_REGEX.test(trimmed)) {
      return { kind: 'vpa', normalized: trimmed.toLowerCase() }
    }
    return { kind: 'invalid', reason: 'Malformed VPA format' }
  }

  const compact = trimmed.replace(/[\s-]+/g, '')
  const withoutCountryCode = compact.startsWith('+91')
    ? compact.slice(3)
    : compact

  if (UPI_NUMBER_REGEX.test(withoutCountryCode)) {
    return { kind: 'upi_number', normalized: withoutCountryCode }
  }

  return {
    kind: 'invalid',
    reason: 'Expected VPA (name@handle) or 8-10 digit UPI number',
  }
}

/**
 * Resolves an 8-10 digit UPI Number into a full VPA (`<digits>@<extension>`),
 * defaulting to `@upi` when no bank extension is provided.
 */
export function resolveUpiNumberToVpa(
  upiNumber: string,
  extension: string = 'upi',
): string {
  const classifiedNumber = classifyUpiHandle(upiNumber)
  if (classifiedNumber.kind !== 'upi_number') {
    throw new MathValidationError(
      'INVALID_UPI_HANDLE',
      'Expected an 8-10 digit UPI number',
    )
  }

  const cleanExtension = extension.trim().replace(/^@+/, '').toLowerCase()
  const candidate = `${classifiedNumber.normalized}@${cleanExtension}`
  const classifiedVpa = classifyUpiHandle(candidate)
  if (classifiedVpa.kind !== 'vpa') {
    throw new MathValidationError(
      'INVALID_UPI_HANDLE',
      'Invalid UPI handle extension',
    )
  }

  return classifiedVpa.normalized
}

/**
 * Resolves a participant's payout handle into a scannable VPA.
 * Existing VPAs (`upiId`) are preserved verbatim without extension overrides;
 * bare 8-10 digit UPI Numbers map cleanly to `<digits>@<extension>` (default `@upi`).
 */
export function resolvePayeeVpa(
  payee: { upiId?: string; upiNumber?: string },
  extension: string = 'upi',
): ResolvedPayeeVpa | null {
  if (payee.upiId) {
    const classifiedId = classifyUpiHandle(payee.upiId)
    if (classifiedId.kind === 'vpa') {
      return { vpa: classifiedId.normalized, source: 'upi_id' }
    }
  }

  if (payee.upiNumber) {
    const classifiedNum = classifyUpiHandle(payee.upiNumber)
    if (classifiedNum.kind === 'upi_number') {
      return {
        vpa: resolveUpiNumberToVpa(classifiedNum.normalized, extension),
        source: 'upi_number',
        rawNumber: classifiedNum.normalized,
      }
    }
  }

  return null
}

/**
 * Builds clean NPCI P2P URIs (both universal static QR and fixed-amount QR)
 * with strict %20 encoding, <= 50-char ASCII note, and zero merchant metadata.
 */
export function buildUpiPaymentLinks(
  params: BuildUpiPaymentLinksParams,
): UpiPaymentLinks {
  assertPositivePaise(params.amountPaise, 'amountPaise')

  const classified = classifyUpiHandle(params.vpa)
  if (classified.kind === 'invalid') {
    throw new MathValidationError('INVALID_UPI_HANDLE', classified.reason)
  }

  const payeeAddress = classified.normalized
  const cleanName = sanitizeAsciiText(params.payeeName) || 'Kiska Member'
  const cleanNoteRaw = sanitizeAsciiText(params.note ?? 'Kiska Settlement')
  const cleanNote = (cleanNoteRaw || 'Kiska Settlement').slice(
    0,
    MAX_NOTE_LENGTH,
  )
  const amountFormatted = formatPaiseDecimal(params.amountPaise)

  const encodedPa = encodeURIComponent(payeeAddress)
  const encodedPn = encodeURIComponent(cleanName)
  const encodedTn = encodeURIComponent(cleanNote)

  const universalUri = `upi://pay?pa=${encodedPa}&pn=${encodedPn}&cu=INR`
  const fixedAmountUri = `upi://pay?pa=${encodedPa}&pn=${encodedPn}&am=${amountFormatted}&cu=INR&tn=${encodedTn}`

  return {
    payeeAddress,
    amountFormatted,
    universalUri,
    fixedAmountUri,
  }
}
