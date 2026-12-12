import {
  assertPositivePaise,
  assertSafeInteger,
  MathValidationError,
} from './money'
import {
  assertValidPayerId,
  compareParticipantIds,
  splitAmountPaise,
  validateUniqueParticipantIds,
  type SplitShare,
} from './split'

export interface ProportionalWeight {
  participantId: string
  weightPaise: number
}

export interface ProportionalAllocation {
  participantId: string
  amountPaise: number
}

export interface ItemizedLineInput {
  id?: string
  name: string
  basePaise: number
  gstBps: number
  participantIds: ReadonlyArray<string>
}

export interface CalculatedLineItem {
  id: string
  name: string
  basePaise: number
  gstBps: number
  taxPaise: number
  totalPaise: number
  shares: SplitShare[]
}

export interface ItemizedBillParticipantShare {
  participantId: string
  itemsSharePaise: number
  adjustmentSharePaise: number
  amountPaise: number
}

export interface CalculateItemizedBillParams {
  payerId: string
  items: ReadonlyArray<ItemizedLineInput>
  extraChargePaise?: number
}

export interface ItemizedBillResult {
  subtotalPaise: number
  totalTaxPaise: number
  adjustmentPaise: number
  grandTotalPaise: number
  items: CalculatedLineItem[]
  shares: ItemizedBillParticipantShare[]
}

/** Computes GST in integer paise using half-up rounding. */
export function calculateItemTaxPaise(
  basePaise: number,
  gstBps: number,
): number {
  assertSafeInteger(basePaise, 'basePaise')
  assertSafeInteger(gstBps, 'gstBps')

  if (basePaise < 0) {
    throw new MathValidationError(
      'NEGATIVE_AMOUNT',
      'basePaise cannot be negative',
    )
  }
  if (gstBps < 0 || gstBps > 10000) {
    throw new MathValidationError(
      'INVALID_PERCENT',
      `gstBps must be between 0 and 10000 (received ${String(gstBps)})`,
    )
  }

  return Math.floor((basePaise * gstBps + 5000) / 10000)
}

/**
 * Allocates an integer surcharge (> 0) or discount (< 0) proportionally by
 * positive integer weights using Hamilton's Largest Remainder Method.
 * Uses non-negative BigInt remainders to avoid negative-modulo bugs and overflow.
 */
export function allocateProportionalPaise(
  adjustmentPaise: number,
  weights: ReadonlyArray<ProportionalWeight>,
): ProportionalAllocation[] {
  assertSafeInteger(adjustmentPaise, 'adjustmentPaise')

  if (weights.length === 0) {
    throw new MathValidationError(
      'INVALID_PARTICIPANTS',
      'weights must contain at least one participant',
    )
  }

  validateUniqueParticipantIds(
    weights.map((w) => w.participantId),
    'weights',
  )

  let totalWeight = 0n
  for (const entry of weights) {
    assertSafeInteger(entry.weightPaise, `weightPaise(${entry.participantId})`)
    if (entry.weightPaise < 0) {
      throw new MathValidationError(
        'NEGATIVE_AMOUNT',
        `weightPaise cannot be negative for "${entry.participantId}"`,
      )
    }
    totalWeight += BigInt(entry.weightPaise)
  }

  if (adjustmentPaise === 0) {
    return weights.map((entry) => ({
      participantId: entry.participantId,
      amountPaise: 0,
    }))
  }

  if (totalWeight <= 0n) {
    throw new MathValidationError(
      'INVALID_AMOUNT',
      'Total weight must be greater than 0 when adjustmentPaise is non-zero',
    )
  }

  const sign = adjustmentPaise < 0 ? -1 : 1
  const absTotal = Math.abs(adjustmentPaise)
  const absTotalBig = BigInt(absTotal)

  const rows = weights.map((entry) => {
    const numerator = absTotalBig * BigInt(entry.weightPaise)
    const base = Number(numerator / totalWeight)
    const remainder = numerator % totalWeight
    return {
      participantId: entry.participantId,
      base,
      remainder,
      extra: 0,
    }
  })

  const baseSum = rows.reduce((sum, row) => sum + row.base, 0)
  const leftover = absTotal - baseSum

  const byLargestRemainder = [...rows].sort((a, b) => {
    if (a.remainder !== b.remainder) {
      return b.remainder > a.remainder ? 1 : -1
    }
    return compareParticipantIds(a.participantId, b.participantId)
  })

  for (let i = 0; i < leftover; i += 1) {
    const target = byLargestRemainder[i]
    if (target) {
      target.extra = 1
    }
  }

  let checkSum = 0
  const result: ProportionalAllocation[] = rows.map((row) => {
    const absAmount = row.base + row.extra
    const amountPaise = absAmount === 0 ? 0 : sign * absAmount
    checkSum += amountPaise
    return {
      participantId: row.participantId,
      amountPaise,
    }
  })

  if (checkSum !== adjustmentPaise) {
    throw new MathValidationError(
      'INVALID_INVARIANT',
      `Proportional allocation sum ${String(checkSum)} !== adjustmentPaise ${String(adjustmentPaise)}`,
    )
  }

  return result
}

/**
 * Calculates an itemized bill with per-dish GST isolation, shared intra-bill
 * rounding fairness, and optional proportional surcharge/discount clamped so
 * grandTotalPaise > 0 and no diner share becomes negative.
 */
export function calculateItemizedBillPaise(
  params: CalculateItemizedBillParams,
): ItemizedBillResult {
  const { items, extraChargePaise = 0 } = params
  const payerId = assertValidPayerId(params.payerId)

  if (items.length === 0) {
    throw new MathValidationError(
      'INVALID_AMOUNT',
      'Itemized bill must contain at least one line item',
    )
  }
  assertSafeInteger(extraChargePaise, 'extraChargePaise')

  const priorRoundingCounts = new Map<string, number>()
  const participantOrder: string[] = []
  const itemsShareTotals = new Map<string, number>()

  let subtotalPaise = 0
  let totalTaxPaise = 0

  const calculatedItems: CalculatedLineItem[] = items.map((item, index) => {
    if (item.name.trim().length === 0) {
      throw new MathValidationError(
        'EMPTY_INPUT',
        `item[${String(index)}].name cannot be blank`,
      )
    }
    assertPositivePaise(item.basePaise, `item[${String(index)}].basePaise`)

    const taxPaise = calculateItemTaxPaise(item.basePaise, item.gstBps)
    const totalPaise = item.basePaise + taxPaise

    const shares = splitAmountPaise(
      totalPaise,
      item.participantIds,
      payerId,
      priorRoundingCounts,
    )

    for (const share of shares) {
      if (!itemsShareTotals.has(share.participantId)) {
        participantOrder.push(share.participantId)
        itemsShareTotals.set(share.participantId, 0)
      }
      itemsShareTotals.set(
        share.participantId,
        (itemsShareTotals.get(share.participantId) ?? 0) + share.amountPaise,
      )
      priorRoundingCounts.set(
        share.participantId,
        (priorRoundingCounts.get(share.participantId) ?? 0) +
          share.roundingDeltaPaise,
      )
    }

    subtotalPaise += item.basePaise
    totalTaxPaise += taxPaise

    return {
      id: item.id ?? `item-${String(index)}`,
      name: item.name,
      basePaise: item.basePaise,
      gstBps: item.gstBps,
      taxPaise,
      totalPaise,
      shares,
    }
  })

  const itemsTotalPaise = subtotalPaise + totalTaxPaise
  // Clamp discounts so grandTotalPaise stays >= 1 paisa; proportional Hamilton
  // allocation guarantees each diner's share remains >= 0.
  const adjustmentPaise = Math.max(extraChargePaise, -(itemsTotalPaise - 1))
  const grandTotalPaise = itemsTotalPaise + adjustmentPaise

  const weights: ProportionalWeight[] = participantOrder.map(
    (participantId) => ({
      participantId,
      weightPaise: itemsShareTotals.get(participantId) ?? 0,
    }),
  )

  const adjustmentAllocations = allocateProportionalPaise(
    adjustmentPaise,
    weights,
  )
  const adjustmentMap = new Map(
    adjustmentAllocations.map((entry) => [
      entry.participantId,
      entry.amountPaise,
    ]),
  )

  let sharesTotal = 0
  const shares: ItemizedBillParticipantShare[] = participantOrder.map(
    (participantId) => {
      const itemsSharePaise = itemsShareTotals.get(participantId) ?? 0
      const adjustmentSharePaise = adjustmentMap.get(participantId) ?? 0
      const amountPaise = itemsSharePaise + adjustmentSharePaise

      if (amountPaise < 0) {
        throw new MathValidationError(
          'INVALID_INVARIANT',
          `Negative diner share for "${participantId}": ${String(amountPaise)}`,
        )
      }

      sharesTotal += amountPaise
      return {
        participantId,
        itemsSharePaise,
        adjustmentSharePaise,
        amountPaise,
      }
    },
  )

  if (sharesTotal !== grandTotalPaise) {
    throw new MathValidationError(
      'INVALID_INVARIANT',
      `Itemized shares sum ${String(sharesTotal)} !== grandTotalPaise ${String(grandTotalPaise)}`,
    )
  }

  return {
    subtotalPaise,
    totalTaxPaise,
    adjustmentPaise,
    grandTotalPaise,
    items: calculatedItems,
    shares,
  }
}
