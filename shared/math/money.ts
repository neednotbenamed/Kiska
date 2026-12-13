export type MathErrorCode =
  | 'EMPTY_INPUT'
  | 'NEGATIVE_AMOUNT'
  | 'TOO_MANY_DECIMALS'
  | 'INVALID_AMOUNT'
  | 'AMOUNT_OUT_OF_RANGE'
  | 'INVALID_INTEGER'
  | 'INVALID_PARTICIPANTS'
  | 'INVALID_PAYER'
  | 'INVALID_PERCENT'
  | 'INVALID_INVARIANT'
  | 'INVALID_UPI_HANDLE'

export class MathValidationError extends Error {
  readonly code: MathErrorCode

  constructor(code: MathErrorCode, message: string) {
    super(message)
    this.name = 'MathValidationError'
    this.code = code
  }
}

const DECIMAL_INPUT_REGEX = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/
const IN_WHOLE_FORMATTER = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
})

/** Asserts that a number is a finite safe integer. */
export function assertSafeInteger(value: number, label: string): number {
  if (!Number.isSafeInteger(value)) {
    throw new MathValidationError(
      'INVALID_INTEGER',
      `${label} must be a safe integer (received ${String(value)})`,
    )
  }
  return value
}

/** Asserts that a number is a positive safe integer (> 0). */
export function assertPositivePaise(value: number, label: string): number {
  assertSafeInteger(value, label)
  if (value <= 0) {
    throw new MathValidationError(
      'INVALID_AMOUNT',
      `${label} must be greater than 0 paise (received ${String(value)})`,
    )
  }
  return value
}

function parseFixedTwoDecimals(
  rawInput: string,
  kind: 'amount' | 'percent',
): number {
  const trimmed = rawInput.trim()
  if (trimmed.length === 0) {
    throw new MathValidationError(
      'EMPTY_INPUT',
      `Input ${kind} cannot be empty`,
    )
  }
  if (trimmed.startsWith('-')) {
    throw new MathValidationError(
      kind === 'amount' ? 'NEGATIVE_AMOUNT' : 'INVALID_PERCENT',
      `Negative ${kind} is not allowed: "${rawInput}"`,
    )
  }

  const dotIndex = trimmed.indexOf('.')
  if (dotIndex !== -1) {
    const decimals = trimmed.slice(dotIndex + 1)
    if (decimals.length > 2 && /^\d+$/.test(decimals)) {
      throw new MathValidationError(
        'TOO_MANY_DECIMALS',
        `At most 2 decimal places are allowed: "${rawInput}"`,
      )
    }
  }

  if (!DECIMAL_INPUT_REGEX.test(trimmed)) {
    throw new MathValidationError(
      kind === 'amount' ? 'INVALID_AMOUNT' : 'INVALID_PERCENT',
      `Malformed ${kind}: "${rawInput}"`,
    )
  }

  const [wholePart = '0', fracPart = ''] = trimmed.split('.')
  const normalizedWhole = wholePart.length === 0 ? '0' : wholePart
  const normalizedFrac = fracPart.padEnd(2, '0')
  const scaled =
    Number.parseInt(normalizedWhole, 10) * 100 +
    Number.parseInt(normalizedFrac, 10)

  if (!Number.isSafeInteger(scaled)) {
    throw new MathValidationError(
      'AMOUNT_OUT_OF_RANGE',
      `${kind} exceeds safe integer range: "${rawInput}"`,
    )
  }

  return scaled
}

/**
 * Parses a decimal rupee string (e.g. "498.50", "0.29", "100") strictly to
 * integer paise without floating-point multiplication.
 */
export function parseRupeesToPaise(input: string): number {
  if (typeof input !== 'string') {
    throw new MathValidationError(
      'INVALID_AMOUNT',
      'Rupee input must be a string',
    )
  }
  return parseFixedTwoDecimals(input, 'amount')
}

/**
 * Formats integer paise into exact en-IN rupee notation (e.g. "₹1,11,000.00",
 * "+₹498.00", "-₹874.00").
 */
export function formatPaiseToINR(
  paise: number,
  options?: { showSign?: boolean },
): string {
  assertSafeInteger(paise, 'paise')

  const absPaise = Math.abs(paise)
  const wholeRupees = Math.floor(absPaise / 100)
  const remPaise = absPaise % 100
  const formatted = `${IN_WHOLE_FORMATTER.format(wholeRupees)}.${String(remPaise).padStart(2, '0')}`

  if (paise < 0) {
    return `-₹${formatted}`
  }
  if (paise > 0 && options?.showSign) {
    return `+₹${formatted}`
  }
  return `₹${formatted}`
}

export interface FormattedINRParts {
  fullText: string
  wholeWithSign: string
  fractionPart: string
}

/**
 * Splits integer paise into whole rupee display with sign prefix (e.g. "₹2,410",
 * "+₹498", "-₹874") and two-digit fractional paise (".00") for editorial numerals.
 */
export function formatPaiseParts(
  paise: number,
  options?: { showSign?: boolean },
): FormattedINRParts {
  const fullText = formatPaiseToINR(paise, options)
  const dotIdx = fullText.lastIndexOf('.')
  if (dotIdx === -1) {
    return {
      fullText,
      wholeWithSign: fullText,
      fractionPart: '',
    }
  }
  return {
    fullText,
    wholeWithSign: fullText.slice(0, dotIdx),
    fractionPart: fullText.slice(dotIdx),
  }
}

/**
 * Converts a GST percentage string or number (e.g. 5, 18, "2.5") strictly to
 * integer basis points (500, 1800, 250) within [0, 10000].
 */
export function parsePercentToBps(input: string | number): number {
  const raw =
    typeof input === 'number'
      ? Number.isFinite(input)
        ? String(input)
        : ''
      : input

  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new MathValidationError(
      'INVALID_PERCENT',
      `Malformed GST percentage: "${String(input)}"`,
    )
  }

  const bps = parseFixedTwoDecimals(raw, 'percent')
  if (bps < 0 || bps > 10000) {
    throw new MathValidationError(
      'INVALID_PERCENT',
      `GST percentage must be between 0 and 100 (received ${String(input)})`,
    )
  }

  return bps
}
