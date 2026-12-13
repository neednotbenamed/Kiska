import { assertPositivePaise, MathValidationError } from './money'

export type UpiProviderCategory = 'app' | 'bank'

export interface UpiDirectoryEntry {
  handle: string
  label: string
  category: UpiProviderCategory
}

export interface UpiProviderMatch {
  handle: string
  label: string
  category: UpiProviderCategory
}

/**
 * Directory of major Indian UPI app and bank VPA extensions.
 */
export const UPI_HANDLE_DIRECTORY: readonly UpiDirectoryEntry[] = [
  // UPI Apps
  { handle: 'ybl', label: 'PhonePe (Yes Bank)', category: 'app' },
  { handle: 'ibl', label: 'PhonePe (IndusInd)', category: 'app' },
  { handle: 'axl', label: 'PhonePe (Axis)', category: 'app' },
  { handle: 'oksbi', label: 'Google Pay (SBI)', category: 'app' },
  { handle: 'okaxis', label: 'Google Pay (Axis)', category: 'app' },
  { handle: 'okicici', label: 'Google Pay (ICICI)', category: 'app' },
  { handle: 'okhdfcbank', label: 'Google Pay (HDFC)', category: 'app' },
  { handle: 'ptyes', label: 'Paytm (Yes Bank)', category: 'app' },
  { handle: 'ptaxis', label: 'Paytm (Axis)', category: 'app' },
  { handle: 'ptsbi', label: 'Paytm (SBI)', category: 'app' },
  { handle: 'pthdfc', label: 'Paytm (HDFC)', category: 'app' },
  { handle: 'paytm', label: 'Paytm', category: 'app' },
  { handle: 'upi', label: 'BHIM', category: 'app' },
  { handle: 'fam', label: 'FamApp', category: 'app' },
  { handle: 'yesfam', label: 'FamApp (Yes Bank)', category: 'app' },
  { handle: 'apl', label: 'Amazon Pay', category: 'app' },
  { handle: 'yapl', label: 'Amazon Pay (Yes Bank)', category: 'app' },
  { handle: 'axisb', label: 'CRED (Axis)', category: 'app' },
  { handle: 'yescred', label: 'CRED (Yes Bank)', category: 'app' },
  { handle: 'naviaxis', label: 'Navi', category: 'app' },
  { handle: 'superyes', label: 'super.money', category: 'app' },
  { handle: 'waaxis', label: 'WhatsApp Pay (Axis)', category: 'app' },
  { handle: 'wahdfcbank', label: 'WhatsApp Pay (HDFC)', category: 'app' },
  { handle: 'waicici', label: 'WhatsApp Pay (ICICI)', category: 'app' },
  { handle: 'wasbi', label: 'WhatsApp Pay (SBI)', category: 'app' },
  { handle: 'ikwik', label: 'MobiKwik', category: 'app' },
  { handle: 'sliceaxis', label: 'Slice', category: 'app' },
  { handle: 'fifederal', label: 'Fi Money', category: 'app' },

  // Banks
  { handle: 'kotak', label: 'Kotak Mahindra Bank', category: 'bank' },
  { handle: 'sbi', label: 'State Bank of India', category: 'bank' },
  { handle: 'hdfcbank', label: 'HDFC Bank', category: 'bank' },
  { handle: 'icici', label: 'ICICI Bank', category: 'bank' },
  { handle: 'axisbank', label: 'Axis Bank', category: 'bank' },
  { handle: 'barodampay', label: 'Bank of Baroda', category: 'bank' },
  { handle: 'pnb', label: 'Punjab National Bank', category: 'bank' },
  { handle: 'cnrb', label: 'Canara Bank', category: 'bank' },
  { handle: 'unionbank', label: 'Union Bank of India', category: 'bank' },
  { handle: 'idfcbank', label: 'IDFC First Bank', category: 'bank' },
  { handle: 'indus', label: 'IndusInd Bank', category: 'bank' },
  { handle: 'federal', label: 'Federal Bank', category: 'bank' },
  { handle: 'yesbank', label: 'Yes Bank', category: 'bank' },
  { handle: 'idbi', label: 'IDBI Bank', category: 'bank' },
  { handle: 'aubank', label: 'AU Small Finance Bank', category: 'bank' },
  { handle: 'rbl', label: 'RBL Bank', category: 'bank' },
  { handle: 'bandhan', label: 'Bandhan Bank', category: 'bank' },
  { handle: 'dbs', label: 'DBS Bank', category: 'bank' },
  { handle: 'indianbank', label: 'Indian Bank', category: 'bank' },
] as const

const DIRECTORY_BY_HANDLE = new Map<string, UpiDirectoryEntry>(
  UPI_HANDLE_DIRECTORY.map((entry) => [entry.handle, entry]),
)

export const UPI_EXTENSIONS = [
  'ybl',
  'kotak',
  'ptyes',
  'upi',
  'oksbi',
  'okaxis',
  'okicici',
  'okhdfcbank',
  'ibl',
  'sbi',
  'hdfcbank',
  'icici',
] as const

export type UpiExtension = string

export type UpiHandleClassification =
  | { kind: 'vpa'; normalized: string }
  | { kind: 'upi_number'; normalized: string }
  | { kind: 'invalid'; reason: string }

export type ResolvedPayeeVpa =
  | { vpa: string; source: 'upi_id'; provider: UpiProviderMatch | null }
  | {
      vpa: string
      source: 'upi_number'
      rawNumber: string
      provider: UpiProviderMatch | null
    }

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

function classifyDirectIdentifier(trimmed: string): UpiHandleClassification {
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
 * Classifies a UPI identifier as a VPA (name@handle), bare UPI Number
 * (8-10 digits after stripping spaces, hyphens, and optional +91 prefix),
 * or invalid. Automatically extracts and validates `pa` from pasted `upi://` links.
 */
export function classifyUpiHandle(input: string): UpiHandleClassification {
  if (typeof input !== 'string') {
    return { kind: 'invalid', reason: 'UPI handle must be a string' }
  }

  const trimmed = input.trim()
  if (trimmed.length === 0) {
    return { kind: 'invalid', reason: 'UPI handle cannot be empty' }
  }

  if (/^upi:\/\//i.test(trimmed)) {
    const queryIdx = trimmed.indexOf('?')
    if (queryIdx === -1) {
      return { kind: 'invalid', reason: 'UPI link is missing query parameters' }
    }
    const params = new URLSearchParams(trimmed.slice(queryIdx + 1))
    const rawPa = params.get('pa')?.trim() ?? ''
    if (rawPa.length === 0 || /^upi:\/\//i.test(rawPa)) {
      return { kind: 'invalid', reason: 'UPI link does not contain a valid pa handle' }
    }
    return classifyDirectIdentifier(rawPa)
  }

  return classifyDirectIdentifier(trimmed)
}

/**
 * Extracts the normalized `pa` value when a full `upi://pay?pa=...` link is
 * pasted into an input; otherwise returns the original text unchanged.
 */
export function extractVpaFromUpiUri(input: string): string {
  const trimmed = input.trim()
  if (!/^upi:\/\//i.test(trimmed)) return input
  const classified = classifyUpiHandle(trimmed)
  return classified.kind === 'invalid' ? input : classified.normalized
}

/**
 * Detects the known Indian UPI app or bank for a full VPA handle.
 */
export function detectUpiProvider(vpa: string): UpiProviderMatch | null {
  const classified = classifyUpiHandle(vpa)
  if (classified.kind !== 'vpa') return null

  const atIndex = classified.normalized.lastIndexOf('@')
  if (atIndex === -1) return null
  const handle = classified.normalized.slice(atIndex + 1)
  const entry = DIRECTORY_BY_HANDLE.get(handle)
  if (!entry) return null

  return {
    handle: entry.handle,
    label: entry.label,
    category: entry.category,
  }
}

/**
 * Resolves an 8-10 digit UPI Number into a full VPA (`<digits>@<extension>`),
 * defaulting to `@ybl` when no bank extension is provided.
 */
export function resolveUpiNumberToVpa(
  upiNumber: string,
  extension: string = 'ybl',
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
 * Resolves a participant's payout handle into a scannable VPA with provider metadata.
 * Existing VPAs (`upiId`) are preserved verbatim without extension overrides;
 * bare 8-10 digit UPI Numbers map cleanly to `<digits>@<extension>` (default `@ybl`).
 */
export function resolvePayeeVpa(
  payee: { upiId?: string; upiNumber?: string },
  extension: string = 'ybl',
): ResolvedPayeeVpa | null {
  if (payee.upiId) {
    const classifiedId = classifyUpiHandle(payee.upiId)
    if (classifiedId.kind === 'vpa') {
      return {
        vpa: classifiedId.normalized,
        source: 'upi_id',
        provider: detectUpiProvider(classifiedId.normalized),
      }
    }
  }

  if (payee.upiNumber) {
    const classifiedNum = classifyUpiHandle(payee.upiNumber)
    if (classifiedNum.kind === 'upi_number') {
      const vpa = resolveUpiNumberToVpa(classifiedNum.normalized, extension)
      return {
        vpa,
        source: 'upi_number',
        rawNumber: classifiedNum.normalized,
        provider: detectUpiProvider(vpa),
      }
    }
  }

  return null
}

/**
 * Builds clean NPCI P2P URIs (both universal static QR and fixed-amount QR)
 * preserving literal `@` in `pa=`, strict `%20` space encoding, <= 50-char ASCII
 * note, and zero merchant metadata.
 */
export function buildUpiPaymentLinks(
  params: BuildUpiPaymentLinksParams,
): UpiPaymentLinks {
  assertPositivePaise(params.amountPaise, 'amountPaise')

  const classified = classifyUpiHandle(params.vpa)
  if (classified.kind === 'invalid') {
    throw new MathValidationError('INVALID_UPI_HANDLE', classified.reason)
  }

  // Verified strictly safe ASCII VPA/number ([a-zA-Z0-9._@-]); keep literal '@'
  const payeeAddress = classified.normalized
  const cleanName = sanitizeAsciiText(params.payeeName) || 'Kiska Member'
  const cleanNoteRaw = sanitizeAsciiText(params.note ?? 'Kiska Settlement')
  const cleanNote = (cleanNoteRaw || 'Kiska Settlement').slice(
    0,
    MAX_NOTE_LENGTH,
  )
  const amountFormatted = formatPaiseDecimal(params.amountPaise)

  const encodedPn = encodeURIComponent(cleanName)
  const encodedTn = encodeURIComponent(cleanNote)

  const universalUri = `upi://pay?pa=${payeeAddress}&pn=${encodedPn}&cu=INR`
  const fixedAmountUri = `upi://pay?pa=${payeeAddress}&pn=${encodedPn}&am=${amountFormatted}&cu=INR&tn=${encodedTn}`

  return {
    payeeAddress,
    amountFormatted,
    universalUri,
    fixedAmountUri,
  }
}
