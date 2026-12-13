import { describe, expect, it } from 'vitest'
import {
  allocateProportionalPaise,
  buildUpiPaymentLinks,
  calculateItemizedBillPaise,
  calculateItemTaxPaise,
  computeSettlementProgress,
  computeTripBalances,
  detectUpiProvider,
  formatPaiseParts,
  formatPaiseToINR,
  MathValidationError,
  parsePercentToBps,
  parseRupeesToPaise,
  parseUpiId,
  simplifyDebts,
  splitAmountPaise,
  UPI_HANDLE_DIRECTORY,
  validateOptionalUpiId,
  type BalanceExpenseInput,
  type BalanceParticipantInput,
  type BalanceSettlementInput,
} from '../index'

function createPrng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (1664525 * state + 1013904223) >>> 0
    return state / 0x100000000
  }
}

describe('money parsing and INR formatting', () => {
  it('parses all 9,999 decimal strings from 0.01 to 99.99 with zero float truncation', () => {
    for (let paise = 1; paise <= 9999; paise += 1) {
      const whole = Math.floor(paise / 100)
      const frac = String(paise % 100).padStart(2, '0')
      expect(parseRupeesToPaise(`${String(whole)}.${frac}`)).toBe(paise)
    }
    expect(parseRupeesToPaise('0.29')).toBe(29)
    expect(parseRupeesToPaise('19.99')).toBe(1999)
    expect(parseRupeesToPaise('.5')).toBe(50)
    expect(parseRupeesToPaise('0')).toBe(0)
  })

  it('rejects negatives, NaN, >2 decimal places, and malformed rupee inputs', () => {
    for (const bad of ['', '   ', '-10', '-0.01', 'NaN', 'Infinity', '12.345', '12.', '.', 'abc', '1e3', '10,000']) {
      expect(() => parseRupeesToPaise(bad)).toThrow(MathValidationError)
    }
  })

  it('formats paise into exact en-IN currency strings', () => {
    expect(formatPaiseToINR(11100000)).toBe('₹1,11,000.00')
    expect(formatPaiseToINR(49800, { showSign: true })).toBe('+₹498.00')
    expect(formatPaiseToINR(-87400, { showSign: true })).toBe('-₹874.00')
    expect(formatPaiseToINR(-87400)).toBe('-₹874.00')
    expect(formatPaiseToINR(0, { showSign: true })).toBe('₹0.00')
  })

  it('parses GST percentages to integer basis points and validates range', () => {
    expect(parsePercentToBps(5)).toBe(500)
    expect(parsePercentToBps(18)).toBe(1800)
    expect(parsePercentToBps('2.5')).toBe(250)
    expect(parsePercentToBps('0')).toBe(0)
    expect(parsePercentToBps(100)).toBe(10000)

    expect(() => parsePercentToBps(-1)).toThrow(MathValidationError)
    expect(() => parsePercentToBps(100.01)).toThrow(MathValidationError)
    expect(() => parsePercentToBps('5.123')).toThrow(MathValidationError)
  })
})

describe('deterministic splitting and multi-dish fairness', () => {
  it('splits ₹100 / 3 into 10000 paise with non-payer-first +1p', () => {
    const shares = splitAmountPaise(10000, ['a', 'b', 'c'], 'a')
    expect(shares).toEqual([
      { participantId: 'a', amountPaise: 3333, roundingDeltaPaise: 0 },
      { participantId: 'b', amountPaise: 3334, roundingDeltaPaise: 1 },
      { participantId: 'c', amountPaise: 3333, roundingDeltaPaise: 0 },
    ])
    expect(shares.reduce((sum, s) => sum + s.amountPaise, 0)).toBe(10000)
  })

  it('prevents multi-dish rounding skew across 3 identical ₹100 dishes', () => {
    const bill = calculateItemizedBillPaise({
      payerId: 'a',
      items: [
        { name: 'Dish 1', basePaise: 10000, gstBps: 0, participantIds: ['a', 'b', 'c'] },
        { name: 'Dish 2', basePaise: 10000, gstBps: 0, participantIds: ['a', 'b', 'c'] },
        { name: 'Dish 3', basePaise: 10000, gstBps: 0, participantIds: ['a', 'b', 'c'] },
      ],
    })

    expect(bill.grandTotalPaise).toBe(30000)
    expect(bill.shares.map((s) => s.amountPaise)).toEqual([10000, 10000, 10000])
  })
})

describe('itemized GST, Hamilton proportional allocation, and over-discount clamping', () => {
  it('calculates fractional half-up GST on ₹133.33 @ 5%', () => {
    const tax = calculateItemTaxPaise(13333, 500)
    expect(tax).toBe(667)
    expect(13333 + tax).toBe(14000)
  })

  it('allocates positive surcharges and negative discounts via Hamilton largest remainder', () => {
    const weights = [
      { participantId: 'a', weightPaise: 60000 },
      { participantId: 'b', weightPaise: 30000 },
      { participantId: 'c', weightPaise: 10000 },
    ]
    const surcharge = allocateProportionalPaise(5000, weights)
    expect(surcharge).toEqual([
      { participantId: 'a', amountPaise: 3000 },
      { participantId: 'b', amountPaise: 1500 },
      { participantId: 'c', amountPaise: 500 },
    ])

    const discount = allocateProportionalPaise(-5000, [
      { participantId: 'a', weightPaise: 10000 },
      { participantId: 'b', weightPaise: 10000 },
      { participantId: 'c', weightPaise: 10000 },
    ])
    expect(discount).toEqual([
      { participantId: 'a', amountPaise: -1667 },
      { participantId: 'b', amountPaise: -1667 },
      { participantId: 'c', amountPaise: -1666 },
    ])
    expect(discount.reduce((sum, d) => sum + d.amountPaise, 0)).toBe(-5000)
  })

  it('clamps over-discounts so grandTotalPaise > 0 and no diner share is negative', () => {
    const bill = calculateItemizedBillPaise({
      payerId: 'a',
      items: [
        { name: 'Tea', basePaise: 5000, gstBps: 0, participantIds: ['a', 'b'] },
        { name: 'Toast', basePaise: 3000, gstBps: 0, participantIds: ['c'] },
      ],
      extraChargePaise: -20000,
    })

    expect(bill.grandTotalPaise).toBe(1)
    expect(bill.adjustmentPaise).toBe(-7999)
    for (const share of bill.shares) {
      expect(share.amountPaise).toBeGreaterThanOrEqual(0)
    }
    expect(bill.shares.reduce((sum, s) => sum + s.amountPaise, 0)).toBe(1)
  })
})

describe('settlements, retroactive edits, and debt simplification', () => {
  const participants: BalanceParticipantInput[] = [
    { id: 'a' },
    { id: 'b' },
    { id: 'c' },
  ]

  it('credits partial repayments without inflating totalTripSpendPaise', () => {
    const expenses: BalanceExpenseInput[] = [
      { id: 'e1', title: 'Dinner', splitType: 'equal', payerId: 'a', totalPaise: 90000 },
    ]
    const settlements: BalanceSettlementInput[] = [
      { fromParticipantId: 'b', toParticipantId: 'a', amountPaise: 30000 },
    ]

    const result = computeTripBalances(participants, expenses, settlements)
    expect(result.totalTripSpendPaise).toBe(90000)

    const byId = new Map(result.balances.map((b) => [b.participantId, b]))
    expect(byId.get('a')?.netPaise).toBe(30000)
    expect(byId.get('b')?.netPaise).toBe(0)
    expect(byId.get('c')?.netPaise).toBe(-30000)
  })

  it('flips direction into a refund when an expense is edited downward after settlement', () => {
    const editedExpenses: BalanceExpenseInput[] = [
      { id: 'e1', title: 'Dinner (corrected)', splitType: 'equal', payerId: 'a', totalPaise: 30000 },
    ]
    const priorSettlement: BalanceSettlementInput[] = [
      { fromParticipantId: 'b', toParticipantId: 'a', amountPaise: 30000 },
    ]

    const result = computeTripBalances(participants, editedExpenses, priorSettlement)
    const transfers = simplifyDebts(result.balances)
    expect(transfers).toEqual([
      { fromParticipantId: 'a', toParticipantId: 'b', amountPaise: 10000 },
      { fromParticipantId: 'c', toParticipantId: 'b', amountPaise: 10000 },
    ])
  })

  it('collapses debt chains and performs Pass 1 exact opposing-pair cancellation', () => {
    // Debt chain: A owes B 20000, B owes C 20000 => net A=-20000, B=0, C=+20000
    const chainExpenses: BalanceExpenseInput[] = [
      { id: 'e1', title: 'Leg 1', splitType: 'subset', payerId: 'b', totalPaise: 20000, participantIds: ['a'] },
      { id: 'e2', title: 'Leg 2', splitType: 'subset', payerId: 'c', totalPaise: 20000, participantIds: ['b'] },
    ]
    const chainBalances = computeTripBalances(participants, chainExpenses)
    expect(simplifyDebts(chainBalances.balances)).toEqual([
      { fromParticipantId: 'a', toParticipantId: 'c', amountPaise: 20000 },
    ])

    // Exact pair cancellation: [-50, -40, -30, +70, +50] -> 3 transfers (not 4)
    const transfers = simplifyDebts([
      { participantId: 'd1', netPaise: -5000 },
      { participantId: 'd2', netPaise: -4000 },
      { participantId: 'd3', netPaise: -3000 },
      { participantId: 'c1', netPaise: 7000 },
      { participantId: 'c2', netPaise: 5000 },
    ])
    expect(transfers).toHaveLength(3)
    expect(transfers).toEqual([
      { fromParticipantId: 'd1', toParticipantId: 'c2', amountPaise: 5000 },
      { fromParticipantId: 'd2', toParticipantId: 'c1', amountPaise: 4000 },
      { fromParticipantId: 'd3', toParticipantId: 'c1', amountPaise: 3000 },
    ])
  })

  it('holds sum(net) === 0, zero middlemen, and exact zero-out across 1,000 randomized trips', () => {
    const rand = createPrng(4202026)

    for (let trip = 0; trip < 1000; trip += 1) {
      const n = 2 + Math.floor(rand() * 6)
      const tripParticipants: BalanceParticipantInput[] = Array.from({ length: n }, (_, i) => ({
        id: `p${String(i)}`,
      }))

      const expenseCount = 1 + Math.floor(rand() * 6)
      const tripExpenses: BalanceExpenseInput[] = []

      for (let e = 0; e < expenseCount; e += 1) {
        const payerId = tripParticipants[Math.floor(rand() * n)]!.id
        const modeRoll = rand()

        if (modeRoll < 0.34) {
          tripExpenses.push({
            id: `exp-${String(e)}`,
            title: `Equal ${String(e)}`,
            splitType: 'equal',
            payerId,
            totalPaise: 1 + Math.floor(rand() * 200000),
          })
        } else if (modeRoll < 0.67) {
          const subset = tripParticipants
            .filter(() => rand() > 0.4)
            .map((p) => p.id)
          const targetIds = subset.length > 0 ? subset : [tripParticipants[0]!.id]
          tripExpenses.push({
            id: `exp-${String(e)}`,
            title: `Subset ${String(e)}`,
            splitType: 'subset',
            payerId,
            totalPaise: 1 + Math.floor(rand() * 200000),
            participantIds: targetIds,
          })
        } else {
          const itemCount = 1 + Math.floor(rand() * 4)
          const gstPool = [0, 500, 1200, 1800]
          const items = Array.from({ length: itemCount }, (_, idx) => {
            const diners = tripParticipants
              .filter(() => rand() > 0.45)
              .map((p) => p.id)
            return {
              id: `i-${String(idx)}`,
              name: `Item ${String(idx)}`,
              basePaise: 1 + Math.floor(rand() * 50000),
              gstBps: gstPool[Math.floor(rand() * gstPool.length)]!,
              participantIds: diners.length > 0 ? diners : [tripParticipants[0]!.id],
            }
          })
          const extraChargePaise = Math.floor((rand() - 0.35) * 4000)
          tripExpenses.push({
            id: `exp-${String(e)}`,
            title: `Itemized ${String(e)}`,
            splitType: 'itemized',
            payerId,
            items,
            extraChargePaise,
          })
        }
      }

      const initialResult = computeTripBalances(tripParticipants, tripExpenses)
      const initialNetSum = initialResult.balances.reduce((sum, b) => sum + b.netPaise, 0)
      expect(initialNetSum).toBe(0)

      const netMap = new Map(initialResult.balances.map((b) => [b.participantId, b.netPaise]))
      const plan = simplifyDebts(initialResult.balances)

      const senders = new Set(plan.map((t) => t.fromParticipantId))
      const receivers = new Set(plan.map((t) => t.toParticipantId))

      for (const transfer of plan) {
        expect(transfer.amountPaise).toBeGreaterThan(0)
        expect(netMap.get(transfer.fromParticipantId)).toBeLessThan(0)
        expect(netMap.get(transfer.toParticipantId)).toBeGreaterThan(0)
        expect(receivers.has(transfer.fromParticipantId)).toBe(false)
        expect(senders.has(transfer.toParticipantId)).toBe(false)
      }

      const settledResult = computeTripBalances(tripParticipants, tripExpenses, plan)
      expect(settledResult.totalTripSpendPaise).toBe(initialResult.totalTripSpendPaise)
      for (const balance of settledResult.balances) {
        expect(balance.netPaise).toBe(0)
      }
    }
  })
})

describe('UPI VPA validation, provider detection, and literal-@ URI builder', () => {
  it('parses valid VPAs, extracts pasted upi:// links, signals needs_handle, and rejects malformed inputs', () => {
    expect(UPI_HANDLE_DIRECTORY.length).toBeGreaterThanOrEqual(35)

    expect(parseUpiId('')).toEqual({ status: 'empty' })
    expect(parseUpiId('   ')).toEqual({ status: 'empty' })

    expect(parseUpiId('  Naksh@KOTAK ')).toEqual({
      status: 'valid',
      upiId: 'naksh@kotak',
      prefix: 'naksh',
      handle: 'kotak',
      provider: {
        handle: 'kotak',
        label: 'Kotak Mahindra Bank',
        category: 'bank',
      },
    })
    expect(parseUpiId('9876543210@ybl')).toEqual({
      status: 'valid',
      upiId: '9876543210@ybl',
      prefix: '9876543210',
      handle: 'ybl',
      provider: {
        handle: 'ybl',
        label: 'PhonePe (Yes Bank)',
        category: 'app',
      },
    })
    expect(parseUpiId('name.sub_1@oksbi')).toEqual({
      status: 'valid',
      upiId: 'name.sub_1@oksbi',
      prefix: 'name.sub_1',
      handle: 'oksbi',
      provider: {
        handle: 'oksbi',
        label: 'Google Pay (SBI)',
        category: 'app',
      },
    })

    // Pasted upi:// links extract and validate clean VPA
    expect(parseUpiId('upi://pay?pa=naksh@kotak&pn=Naksh&cu=INR')).toEqual({
      status: 'valid',
      upiId: 'naksh@kotak',
      prefix: 'naksh',
      handle: 'kotak',
      provider: {
        handle: 'kotak',
        label: 'Kotak Mahindra Bank',
        category: 'bank',
      },
    })
    expect(parseUpiId('upi://pay?pa=Naksh%40OKSBI&pn=Naksh&am=498.00')).toMatchObject({
      status: 'valid',
      upiId: 'naksh@oksbi',
    })

    // Bare prefixes (names or digits without @handle) request handle selection
    expect(parseUpiId('naksh')).toEqual({
      status: 'needs_handle',
      prefix: 'naksh',
    })
    expect(parseUpiId('9876543210')).toEqual({
      status: 'needs_handle',
      prefix: '9876543210',
    })

    // Malformed strings fail cleanly
    expect(parseUpiId('@kotak').status).toBe('invalid')
    expect(parseUpiId('a@@b').status).toBe('invalid')
    expect(parseUpiId('naksh patel').status).toBe('invalid')
    expect(parseUpiId('naksh@').status).toBe('invalid')
    expect(parseUpiId('n').status).toBe('invalid')

    // validateOptionalUpiId enforces full VPA on submit while allowing empty
    expect(validateOptionalUpiId('')).toEqual({ ok: true, upiId: undefined })
    expect(validateOptionalUpiId('naksh@kotak')).toEqual({
      ok: true,
      upiId: 'naksh@kotak',
    })
    expect(validateOptionalUpiId('9876543210').ok).toBe(false)
    expect(validateOptionalUpiId('naksh').ok).toBe(false)
    expect(validateOptionalUpiId('bad@@vpa').ok).toBe(false)

    // Provider recognition across Indian banks & apps + custom handle fallback
    expect(detectUpiProvider('diya@ybl')?.label).toBe('PhonePe (Yes Bank)')
    expect(detectUpiProvider('charan@oksbi')?.label).toBe('Google Pay (SBI)')
    expect(detectUpiProvider('arun@sbi')?.label).toBe('State Bank of India')
    expect(detectUpiProvider('meera@hdfcbank')?.label).toBe('HDFC Bank')
    expect(detectUpiProvider('kiran@fam')?.label).toBe('FamApp')
    expect(detectUpiProvider('user@custombank')).toBeNull()
    expect(parseUpiId('user@custombank')).toMatchObject({
      status: 'valid',
      upiId: 'user@custombank',
      provider: null,
    })
  })

  it('builds literal-@ P2P universal and fixed-amount UPI links without forbidden tags or + encoding', () => {
    const links = buildUpiPaymentLinks({
      vpa: 'charan@okicici',
      payeeName: 'Charan Kumar',
      amountPaise: 49800,
      note: 'Arunachal Pradesh Trip Settlement — Very Long ASCII Note Exceeding Limit',
    })

    expect(links.universalUri).toBe(
      'upi://pay?pa=charan@okicici&pn=Charan%20Kumar&cu=INR',
    )
    expect(links.fixedAmountUri).toMatch(
      /^upi:\/\/pay\?pa=charan@okicici&pn=Charan%20Kumar&am=498\.00&cu=INR&tn=/,
    )

    const kotakLinks = buildUpiPaymentLinks({
      vpa: 'naksh@kotak',
      payeeName: 'Naksh',
      amountPaise: 49800,
      note: 'Kiska Settlement',
    })
    expect(kotakLinks.universalUri).toBe(
      'upi://pay?pa=naksh@kotak&pn=Naksh&cu=INR',
    )
    expect(kotakLinks.fixedAmountUri).toBe(
      'upi://pay?pa=naksh@kotak&pn=Naksh&am=498.00&cu=INR&tn=Kiska%20Settlement',
    )

    // Strictly preserve literal '@', zero %40, zero +, zero merchant tags
    for (const uri of [
      links.universalUri,
      links.fixedAmountUri,
      kotakLinks.universalUri,
      kotakLinks.fixedAmountUri,
    ]) {
      expect(uri).not.toContain('%40')
      expect(uri).not.toContain('+')
      expect(uri).not.toMatch(/[?&](mc|tr|orgid|mode)=/)
    }
    expect(links.universalUri).not.toContain('&am=')
    expect(kotakLinks.universalUri).not.toContain('&am=')

    const tnEncoded = links.fixedAmountUri.split('&tn=')[1]!
    expect(decodeURIComponent(tnEncoded).length).toBeLessThanOrEqual(50)

    // Bare prefixes without @handle are rejected by buildUpiPaymentLinks
    expect(() =>
      buildUpiPaymentLinks({
        vpa: '9876543210',
        payeeName: 'Diya',
        amountPaise: 10000,
      }),
    ).toThrow()
  })

  it('stress-tests 12-friend trip with 15 mixed-GST items, surcharge/discount, ₹9,99,999.99 bill, repayments, and downward edit', () => {
    const friends: BalanceParticipantInput[] = Array.from(
      { length: 12 },
      (_, idx) => ({
        id: `p${String(idx + 1)}`,
        name: `Friend ${String(idx + 1)}`,
      }),
    )
    const allIds = friends.map((f) => f.id)
    const gstRates = [0, 2.5, 5, 12, 18, 28]

    const items = Array.from({ length: 15 }, (_, idx) => {
      const subsetCount = (idx % 12) + 1
      return {
        id: `dish-${String(idx + 1)}`,
        name: `Dish ${String(idx + 1)}`,
        basePaise: 12345 + idx * 1777,
        gstBps: parsePercentToBps(gstRates[idx % gstRates.length]!),
        participantIds: allIds.slice(0, subsetCount),
      }
    })

    // Bill 1: 15 mixed-GST dishes + ₹500.05 proportional surcharge
    // Bill 2: ₹9,99,999.99 high-value equal bill
    // Bill 3: Over-discounted itemized bill testing negative-share clamp
    const initialExpenses: BalanceExpenseInput[] = [
      {
        id: 'stress-15-item',
        title: 'Mega Banquet',
        splitType: 'itemized',
        payerId: 'p1',
        items,
        extraChargePaise: parseRupeesToPaise('500.05'),
      },
      {
        id: 'stress-huge',
        title: 'Helicopter Charter',
        splitType: 'equal',
        payerId: 'p2',
        totalPaise: parseRupeesToPaise('999999.99'),
      },
      {
        id: 'stress-discount',
        title: 'Cafe Coupon Clamp',
        splitType: 'itemized',
        payerId: 'p3',
        items: [
          {
            id: 'coffee',
            name: 'Coffee',
            basePaise: 10000,
            gstBps: 500,
            participantIds: ['p1', 'p2', 'p3'],
          },
        ],
        extraChargePaise: -20000, // exceeds 10500 subtotal+tax; clamps to 1 paise grand total
      },
    ]

    const res1 = computeTripBalances(friends, initialExpenses)
    const sumNet1 = res1.balances.reduce((acc, b) => acc + b.netPaise, 0)
    expect(sumNet1).toBe(0)
    for (const b of res1.balances) {
      expect(b.actualSharePaise).toBeGreaterThanOrEqual(0)
    }

    const plan1 = simplifyDebts(res1.balances)
    expect(plan1.length).toBeLessThanOrEqual(11)

    // Apply partial repayments (50% of first two transfers)
    const partialSettlements: BalanceSettlementInput[] = plan1
      .slice(0, 2)
      .map((t, idx) => ({
        id: `settle-${String(idx)}`,
        fromParticipantId: t.fromParticipantId,
        toParticipantId: t.toParticipantId,
        amountPaise: Math.floor(t.amountPaise / 2),
      }))

    const res2 = computeTripBalances(friends, initialExpenses, partialSettlements)
    expect(res2.totalTripSpendPaise).toBe(res1.totalTripSpendPaise)
    expect(res2.balances.reduce((acc, b) => acc + b.netPaise, 0)).toBe(0)

    // Retroactive downward edit on Helicopter Charter from ₹9,99,999.99 down to ₹120.00
    const editedExpenses: BalanceExpenseInput[] = [
      initialExpenses[0]!,
      {
        id: 'stress-huge',
        title: 'Helicopter Charter (adjusted)',
        splitType: 'equal',
        payerId: 'p2',
        totalPaise: parseRupeesToPaise('120.00'),
      },
      initialExpenses[2]!,
    ]

    const res3 = computeTripBalances(friends, editedExpenses, partialSettlements)
    expect(res3.balances.reduce((acc, b) => acc + b.netPaise, 0)).toBe(0)

    const fullSettlePlan = simplifyDebts(res3.balances)
    const settled = computeTripBalances(friends, editedExpenses, [
      ...partialSettlements,
      ...fullSettlePlan,
    ])
    for (const b of settled.balances) {
      expect(b.netPaise).toBe(0)
    }
  })

  it('splits formatted INR parts and computes proportional settlement progress without float drift', () => {
    expect(formatPaiseParts(241000)).toEqual({
      fullText: '₹2,410.00',
      wholeWithSign: '₹2,410',
      fractionPart: '.00',
    })
    expect(formatPaiseParts(49850, { showSign: true })).toEqual({
      fullText: '+₹498.50',
      wholeWithSign: '+₹498',
      fractionPart: '.50',
    })
    expect(formatPaiseParts(-87400, { showSign: true })).toEqual({
      fullText: '-₹874.00',
      wholeWithSign: '-₹874',
      fractionPart: '.00',
    })

    const initial = computeSettlementProgress(
      [
        { fromParticipantId: 'diya', toParticipantId: 'charan', amountPaise: 49800 },
        { fromParticipantId: 'diya', toParticipantId: 'bhavya', amountPaise: 28800 },
        { fromParticipantId: 'diya', toParticipantId: 'aarav', amountPaise: 8800 },
      ],
      [],
      'diya',
    )
    expect(initial.settledPaise).toBe(0)
    expect(initial.remainingPaise).toBe(87400)
    expect(initial.yourRemainingPaise).toBe(87400)
    expect(initial.totalPoolPaise).toBe(87400)
    expect(initial.settledPercent).toBe(0)
    expect(initial.yourOwedPercent).toBe(100)

    const partial = computeSettlementProgress(
      [
        { fromParticipantId: 'diya', toParticipantId: 'charan', amountPaise: 19800 },
        { fromParticipantId: 'diya', toParticipantId: 'bhavya', amountPaise: 28800 },
        { fromParticipantId: 'diya', toParticipantId: 'aarav', amountPaise: 8800 },
      ],
      [{ amountPaise: 30000 }],
      'charan',
    )
    expect(partial.settledPaise).toBe(30000)
    expect(partial.remainingPaise).toBe(57400)
    expect(partial.yourRemainingPaise).toBe(0)
    expect(partial.totalPoolPaise).toBe(87400)
    expect(partial.settledPercent + partial.otherUnsettledPercent).toBeCloseTo(100, 6)
  })
})
