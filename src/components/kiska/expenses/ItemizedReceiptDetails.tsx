import { formatPaiseToINR } from '../../../../shared/math'
import type { WorkspaceExpense, WorkspaceParticipant } from '@/lib/types'

interface ItemizedReceiptDetailsProps {
  expense: WorkspaceExpense
  participants: WorkspaceParticipant[]
}

export function ItemizedReceiptDetails({
  expense,
  participants,
}: ItemizedReceiptDetailsProps) {
  const nameMap = new Map(participants.map((p) => [p._id, p.name]))

  return (
    <div className="mt-3 rounded-[8px] border border-[#E6E4DD] bg-[#FAF9F6] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E4DD] bg-[#F3F1EA] px-4 py-2">
        <span className="label-kicker">Itemized Receipt</span>
        <span className="text-[11px] font-semibold text-[#141413]/60">
          GST calculated per dish (CGST + SGST combined)
        </span>
      </div>

      <div className="divide-y divide-[#E6E4DD]">
        {expense.items.map((item) => {
          const dinerNames = item.assignedParticipantIds
            .map((id) => nameMap.get(id) ?? 'Member')
            .join(', ')

          return (
            <div
              key={item._id}
              className="grid grid-cols-1 gap-1.5 px-4 py-2.5 sm:grid-cols-12 sm:items-center"
            >
              <div className="sm:col-span-6">
                <p className="text-sm font-semibold text-[#141413]">
                  {item.name}
                </p>
                <p className="text-xs text-[#141413]/60">{dinerNames}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-[#141413]/75 tabular-nums sm:col-span-4 sm:justify-end">
                <span>{formatPaiseToINR(item.basePaise)}</span>
                {item.gstBps > 0 ? (
                  <span className="rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[11px] font-semibold text-[#B45309]">
                    +{item.gstBps / 100}% GST ({formatPaiseToINR(item.taxPaise)})
                  </span>
                ) : (
                  <span className="text-[#141413]/50">0% GST</span>
                )}
              </div>

              <div className="text-sm font-semibold text-[#141413] tabular-nums sm:col-span-2 sm:text-right">
                {formatPaiseToINR(item.totalPaise)}
              </div>
            </div>
          )
        })}

        {expense.adjustmentPaise !== 0 && (
          <div className="flex items-center justify-between px-4 py-2 text-xs text-[#141413]/80 tabular-nums">
            <span>
              {expense.adjustmentPaise > 0
                ? 'Extra charge (proportional)'
                : 'Discount (proportional)'}
            </span>
            <span className="font-semibold text-[#141413]">
              {formatPaiseToINR(expense.adjustmentPaise, { showSign: true })}
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E6E4DD] bg-[#F3F1EA]/60 px-4 py-2 text-xs text-[#141413]/70 tabular-nums">
        <span>
          Subtotal {formatPaiseToINR(expense.subtotalPaise)} · Tax{' '}
          {formatPaiseToINR(expense.totalTaxPaise)}
        </span>
        <span className="font-semibold text-[#141413]">
          Total {formatPaiseToINR(expense.totalPaise)}
        </span>
      </div>
    </div>
  )
}
