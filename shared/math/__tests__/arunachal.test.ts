import { describe, expect, it } from 'vitest'
import {
  computeTripBalances,
  formatPaiseToINR,
  parsePercentToBps,
  parseRupeesToPaise,
  simplifyDebts,
  type BalanceExpenseInput,
  type BalanceParticipantInput,
} from '../index'

describe('Arunachal Pradesh 4-friend trip benchmark', () => {
  const participants: BalanceParticipantInput[] = [
    { id: 'aarav', name: 'Aarav' },
    { id: 'bhavya', name: 'Bhavya' },
    { id: 'charan', name: 'Charan' },
    { id: 'diya', name: 'Diya' },
  ]

  const expenses: BalanceExpenseInput[] = [
    {
      id: 'exp-momos',
      title: 'Tawang Roadside Momos',
      splitType: 'equal',
      payerId: 'aarav',
      totalPaise: parseRupeesToPaise('400.00'),
    },
    {
      id: 'exp-cab',
      title: 'Shared Sumo Cab',
      splitType: 'subset',
      payerId: 'bhavya',
      totalPaise: parseRupeesToPaise('900.00'),
      participantIds: ['bhavya', 'charan', 'diya'],
    },
    {
      id: 'exp-bomdila',
      title: 'Bomdila Restaurant',
      splitType: 'itemized',
      payerId: 'charan',
      items: [
        {
          id: 'thukpa',
          name: 'Thukpa',
          basePaise: parseRupeesToPaise('600'),
          gstBps: parsePercentToBps(5),
          participantIds: ['aarav', 'bhavya', 'charan'],
        },
        {
          id: 'platter',
          name: 'Special Platter',
          basePaise: parseRupeesToPaise('400'),
          gstBps: parsePercentToBps(18),
          participantIds: ['diya'],
        },
        {
          id: 'water',
          name: 'Bottled Water',
          basePaise: parseRupeesToPaise('8'),
          gstBps: parsePercentToBps(0),
          participantIds: ['aarav', 'bhavya', 'charan', 'diya'],
        },
      ],
    },
  ]

  it('computes exact paise totals, net balances, audit breakdown, and 3 transfers', () => {
    const result = computeTripBalances(participants, expenses)

    expect(result.totalTripSpendPaise).toBe(241000)
    expect(formatPaiseToINR(result.totalTripSpendPaise)).toBe('₹2,410.00')

    const byId = new Map(result.balances.map((b) => [b.participantId, b]))

    expect(byId.get('aarav')).toMatchObject({
      paidPaise: 40000,
      actualSharePaise: 31200,
      netPaise: 8800,
    })
    expect(formatPaiseToINR(byId.get('aarav')!.netPaise, { showSign: true })).toBe('+₹88.00')

    expect(byId.get('bhavya')).toMatchObject({
      paidPaise: 90000,
      actualSharePaise: 61200,
      netPaise: 28800,
    })
    expect(formatPaiseToINR(byId.get('bhavya')!.netPaise, { showSign: true })).toBe('+₹288.00')

    expect(byId.get('charan')).toMatchObject({
      paidPaise: 111000,
      actualSharePaise: 61200,
      netPaise: 49800,
    })
    expect(formatPaiseToINR(byId.get('charan')!.netPaise, { showSign: true })).toBe('+₹498.00')

    expect(byId.get('diya')).toMatchObject({
      paidPaise: 0,
      actualSharePaise: 87400,
      netPaise: -87400,
    })
    expect(formatPaiseToINR(byId.get('diya')!.netPaise, { showSign: true })).toBe('-₹874.00')

    // Verify per-bill itemized breakdown includes GST isolation for Diya
    const diyaBomdila = byId
      .get('diya')!
      .breakdown.find((entry) => entry.expenseId === 'exp-bomdila')
    expect(diyaBomdila?.sharePaise).toBe(47400)
    expect(diyaBomdila?.items).toEqual([
      {
        name: 'Special Platter',
        basePaise: 40000,
        gstBps: 1800,
        taxPaise: 7200,
        itemTotalPaise: 47200,
        sharePaise: 47200,
      },
      {
        name: 'Bottled Water',
        basePaise: 800,
        gstBps: 0,
        taxPaise: 0,
        itemTotalPaise: 800,
        sharePaise: 200,
      },
    ])

    const transfers = simplifyDebts(result.balances)
    expect(transfers).toEqual([
      { fromParticipantId: 'diya', toParticipantId: 'charan', amountPaise: 49800 },
      { fromParticipantId: 'diya', toParticipantId: 'bhavya', amountPaise: 28800 },
      { fromParticipantId: 'diya', toParticipantId: 'aarav', amountPaise: 8800 },
    ])
  })
})
