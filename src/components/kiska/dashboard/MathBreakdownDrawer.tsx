import { formatPaiseToINR } from '../../../../shared/math'
import { ResponsiveSheet } from '@/components/kiska/ResponsiveSheet'
import { formatShortDate } from '@/lib/format'
import type {
  WorkspaceBalance,
  WorkspaceExpense,
  WorkspaceParticipant,
  WorkspaceSettlement,
} from '@/lib/types'
import { cn } from '@/lib/utils'

interface MathBreakdownDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  participant: WorkspaceParticipant | null
  balance: WorkspaceBalance | null
  participants: WorkspaceParticipant[]
  expenses: WorkspaceExpense[]
  settlements: WorkspaceSettlement[]
}

export function MathBreakdownDrawer({
  open,
  onOpenChange,
  participant,
  balance,
  participants,
  expenses,
  settlements,
}: MathBreakdownDrawerProps) {
  if (!participant || !balance) return null

  const participantNameMap = new Map(participants.map((p) => [p._id, p.name]))
  const expenseMap = new Map(expenses.map((e) => [e._id, e]))

  const relevantSettlements = settlements.filter(
    (s) =>
      s.fromParticipantId === participant._id ||
      s.toParticipantId === participant._id,
  )

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={`${participant.name} · Math Breakdown`}
      description="Exact paise-level reconciliation across bills, per-item GST, and settlements."
    >
      <div className="flex flex-col gap-6">
        {/* Reconciling Equation Box */}
        <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FAF9F6] p-4">
          <p className="label-kicker">Reconciling Equation</p>
          <p className="mt-1 text-xs text-[#141413]/70">
            Paid − Share + Sent − Received = Net Balance
          </p>

          <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#E6E4DD] pt-3 sm:grid-cols-4">
            <div>
              <span className="text-[11px] font-semibold text-[#141413]/60">
                Total Paid
              </span>
              <p className="text-sm font-semibold text-[#141413] tabular-nums">
                {formatPaiseToINR(balance.paidPaise)}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-semibold text-[#141413]/60">
                Total Share
              </span>
              <p className="text-sm font-semibold text-[#141413] tabular-nums">
                {formatPaiseToINR(balance.actualSharePaise)}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-semibold text-[#141413]/60">
                Sent / Recv
              </span>
              <p className="text-sm font-semibold text-[#141413] tabular-nums">
                {formatPaiseToINR(balance.settlementsSentPaise)} /{' '}
                {formatPaiseToINR(balance.settlementsReceivedPaise)}
              </p>
            </div>
            <div>
              <span className="text-[11px] font-semibold text-[#141413]/60">
                Net Balance
              </span>
              <p
                className={cn(
                  'font-serif text-base font-bold tabular-nums',
                  balance.netPaise > 0
                    ? 'text-[#0F6E4A]'
                    : balance.netPaise < 0
                      ? 'text-[#C2412D]'
                      : 'text-[#141413]',
                )}
              >
                {formatPaiseToINR(balance.netPaise, { showSign: true })}
              </p>
            </div>
          </div>
        </div>

        {/* Bill-by-bill breakdown */}
        <section className="flex flex-col gap-3">
          <h3 className="label-kicker">
            Expenses ({balance.breakdown.length})
          </h3>

          {balance.breakdown.length === 0 ? (
            <p className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] px-4 py-6 text-center text-sm text-[#141413]/60">
              No expense entries involve {participant.name} yet.
            </p>
          ) : (
            <div className="divide-y divide-[#E6E4DD] rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]">
              {balance.breakdown.map((entry) => {
                const rawExpense = expenseMap.get(
                  entry.expenseId as WorkspaceExpense['_id'],
                )
                const roundingDelta =
                  rawExpense?.computedShares.find(
                    (s) => s.participantId === participant._id,
                  )?.roundingDeltaPaise ?? 0

                return (
                  <div key={entry.expenseId} className="flex flex-col gap-2.5 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-serif text-base font-semibold text-[#141413]">
                            {entry.title}
                          </p>
                          <span className="rounded-[6px] border border-[#E6E4DD] bg-[#F3F1EA] px-2 py-0.5 text-[11px] font-semibold capitalize text-[#141413]/80">
                            {entry.splitType}
                          </span>
                          {roundingDelta > 0 && (
                            <span className="rounded-[6px] bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#B45309] tabular-nums">
                              +{formatPaiseToINR(roundingDelta)} rounding
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-[#141413]/60 tabular-nums">
                          {rawExpense ? `${formatShortDate(rawExpense.expenseDate)} · ` : ''}
                          Bill total {formatPaiseToINR(entry.expenseTotalPaise)}
                        </p>
                      </div>

                      <span
                        className={cn(
                          'shrink-0 text-sm font-semibold tabular-nums',
                          entry.netImpactPaise > 0
                            ? 'text-[#0F6E4A]'
                            : entry.netImpactPaise < 0
                              ? 'text-[#C2412D]'
                              : 'text-[#141413]/70',
                        )}
                      >
                        {formatPaiseToINR(entry.netImpactPaise, { showSign: true })}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-4 text-xs text-[#141413]/80 tabular-nums">
                      <span>Paid: {formatPaiseToINR(entry.paidPaise)}</span>
                      <span>Share: {formatPaiseToINR(entry.sharePaise)}</span>
                    </div>

                    {entry.items && entry.items.length > 0 && (
                      <div className="mt-1 rounded-[8px] border border-[#E6E4DD] bg-[#FAF9F6] px-3 py-2">
                        <div className="divide-y divide-[#E6E4DD]">
                          {entry.items.map((item, idx) => (
                            <div
                              key={`${entry.expenseId}-${item.name}-${String(idx)}`}
                              className="flex items-center justify-between gap-2 py-1.5 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-[#141413]">
                                  {item.name}
                                </span>
                                {item.gstBps > 0 && (
                                  <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309] tabular-nums">
                                    {item.gstBps / 100}% GST (+
                                    {formatPaiseToINR(item.taxPaise)})
                                  </span>
                                )}
                              </div>
                              <span className="font-semibold text-[#141413] tabular-nums">
                                {formatPaiseToINR(item.sharePaise)}
                              </span>
                            </div>
                          ))}
                          {entry.adjustmentSharePaise !== undefined &&
                            entry.adjustmentSharePaise !== 0 && (
                              <div className="flex items-center justify-between py-1.5 text-xs">
                                <span className="text-[#141413]/75">
                                  Proportional adjustment
                                </span>
                                <span className="font-semibold text-[#141413] tabular-nums">
                                  {formatPaiseToINR(entry.adjustmentSharePaise, {
                                    showSign: true,
                                  })}
                                </span>
                              </div>
                            )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* Settlements section */}
        <section className="flex flex-col gap-3">
          <h3 className="label-kicker">
            Settlements ({relevantSettlements.length})
          </h3>
          {relevantSettlements.length === 0 ? (
            <p className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] px-4 py-5 text-center text-sm text-[#141413]/60">
              No settlements recorded for {participant.name} yet.
            </p>
          ) : (
            <div className="divide-y divide-[#E6E4DD] rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]">
              {relevantSettlements.map((s) => {
                const isSender = s.fromParticipantId === participant._id
                const partnerName = participantNameMap.get(
                  isSender ? s.toParticipantId : s.fromParticipantId,
                )
                return (
                  <div
                    key={s._id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-[#141413]">
                        {isSender
                          ? `Paid ${partnerName ?? 'member'}`
                          : `Received from ${partnerName ?? 'member'}`}
                      </p>
                      {s.note && (
                        <p className="text-xs text-[#141413]/60">{s.note}</p>
                      )}
                    </div>
                    <span
                      className={cn(
                        'font-semibold tabular-nums',
                        isSender ? 'text-[#0F6E4A]' : 'text-[#141413]',
                      )}
                    >
                      {isSender ? '+' : '-'}
                      {formatPaiseToINR(s.amountPaise)}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
        </section>
      </div>
    </ResponsiveSheet>
  )
}
