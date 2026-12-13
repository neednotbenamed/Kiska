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

export type ParsedUpiId =
  | { status: 'empty' }
  | {
      status: 'valid'
      upiId: string
      prefix: string
      handle: string
      provider: UpiProviderMatch | null
    }
  | { status: 'needs_handle'; prefix: string }
  | { status: 'invalid'; reason: string }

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

  // Major Banks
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

const VPA_REGEX = /^([a-zA-Z0-9._-]{2,256})@([a-zA-Z0-9]{2,64})$/
const PREFIX_REGEX = /^[a-zA-Z0-9._-]{2,256}$/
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
 * Detects the known Indian UPI app or bank for a full VPA handle.
 */
export function detectUpiProvider(vpa: string): UpiProviderMatch | null {
  if (typeof vpa !== 'string') return null
  const match = VPA_REGEX.exec(vpa.trim())
  if (!match || !match[2]) return null

  const handle = match[2].toLowerCase()
  const entry = DIRECTORY_BY_HANDLE.get(handle)
  if (!entry) return null

  return {
    handle: entry.handle,
    label: entry.label,
    category: entry.category,
  }
}

function classifyCandidate(candidate: string): ParsedUpiId {
  if (/\s/.test(candidate)) {
    return { status: 'invalid', reason: 'UPI ID cannot contain spaces' }
  }

  if (candidate.includes('@')) {
    const match = VPA_REGEX.exec(candidate)
    if (match && match[1] && match[2]) {
      const prefix = match[1].toLowerCase()
      const handle = match[2].toLowerCase()
      const upiId = `${prefix}@${handle}`
      return {
        status: 'valid',
        upiId,
        prefix,
        handle,
        provider: detectUpiProvider(upiId),
      }
    }

    const atParts = candidate.split('@')
    if (atParts.length > 2) {
      return { status: 'invalid', reason: 'UPI ID can contain only one @' }
    }
    const [rawPrefix = '', rawHandle = ''] = atParts
    if (rawPrefix.length < 2) {
      return {
        status: 'invalid',
        reason: 'Enter at least 2 characters before @ (e.g. naksh@kotak)',
      }
    }
    if (rawHandle.length < 2) {
      return {
        status: 'invalid',
        reason: 'Add a valid bank or app handle after @ (e.g. @kotak, @oksbi)',
      }
    }
    return {
      status: 'invalid',
      reason: 'Malformed UPI ID — use format name@bank (letters, digits, ., _, -)',
    }
  }

  if (candidate.length < 2) {
    return {
      status: 'invalid',
      reason: 'Enter at least 2 characters before picking a @handle',
    }
  }

  if (PREFIX_REGEX.test(candidate)) {
    return {
      status: 'needs_handle',
      prefix: candidate.toLowerCase(),
    }
  }

  return {
    status: 'invalid',
    reason: 'UPI ID prefix may only use letters, digits, ., _, or -',
  }
}

/**
 * Validates and normalizes a UPI ID into a strict `<prefix>@<handle>` VPA.
 * Automatically extracts `pa` when a full `upi://pay?pa=...` link is pasted,
 * and signals `needs_handle` when a valid prefix has no `@handle` yet.
 */
export function parseUpiId(input: string): ParsedUpiId {
  if (typeof input !== 'string') {
    return { status: 'invalid', reason: 'UPI ID must be a string' }
  }

  const trimmed = input.trim()
  if (trimmed.length === 0) {
    return { status: 'empty' }
  }

  if (/^upi:\/\//i.test(trimmed)) {
    const queryIdx = trimmed.indexOf('?')
    if (queryIdx === -1) {
      return { status: 'invalid', reason: 'UPI link is missing query parameters' }
    }
    const params = new URLSearchParams(trimmed.slice(queryIdx + 1))
    const rawPa = params.get('pa')?.trim() ?? ''
    if (rawPa.length === 0 || /^upi:\/\//i.test(rawPa)) {
      return {
        status: 'invalid',
        reason: 'UPI link does not contain a valid pa handle',
      }
    }
    return classifyCandidate(rawPa)
  }

  return classifyCandidate(trimmed)
}

/**
 * Validates an optional UPI ID input before submission. Empty input succeeds
 * with `upiId: undefined`; incomplete prefixes or malformed strings fail with
 * an explicit message.
 */
export function validateOptionalUpiId(
  input: string,
): { ok: true; upiId?: string } | { ok: false; message: string } {
  const parsed = parseUpiId(input)
  if (parsed.status === 'empty') {
    return { ok: true, upiId: undefined }
  }
  if (parsed.status === 'valid') {
    return { ok: true, upiId: parsed.upiId }
  }
  if (parsed.status === 'needs_handle') {
    return {
      ok: false,
      message:
        'Select a @bank/app extension from the dropdown or enter a full UPI ID.',
    }
  }
  return { ok: false, message: parsed.reason }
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

  const parsed = parseUpiId(params.vpa)
  if (parsed.status !== 'valid') {
    throw new MathValidationError(
      'INVALID_UPI_HANDLE',
      parsed.status === 'invalid'
        ? parsed.reason
        : 'Valid UPI ID (name@handle) is required',
    )
  }

  const payeeAddress = parsed.upiId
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
