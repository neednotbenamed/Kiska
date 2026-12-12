import { ArrowRight, CheckCircle2 } from 'lucide-react'
import { formatPaiseToINR } from '../../../../shared/math'
import type { WorkspaceParticipant, WorkspaceTransfer } from '@/lib/types'

interface SettleUpPreviewProps {
  tripName: string
  participants: WorkspaceParticipant[]
  transfers: ReadonlyArray<WorkspaceTransfer>
}

export function SettleUpPreview({
  tripName,
  participants,
  transfers,
}: SettleUpPreviewProps) {
  const nameMap = new Map<string, string>(participants.map((p) => [p._id, p.name]))

  if (transfers.length === 0) {
    return (
      <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-8 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-full bg-[#ECF7F2] text-[#0F6E4A]">
          <CheckCircle2 className="size-5" />
        </div>
        <h3 className="mt-3 font-serif text-xl font-semibold text-[#141413]">
          {tripName} is all settled
        </h3>
        <p className="mt-1 text-sm text-[#141413]/65">
          Every friend&apos;s net balance is currently ₹0.00.
        </p>
      </div>
    )
  }

  return (
    <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6E4DD] bg-[#FAF9F6] px-5 py-4">
        <div>
          <h3 className="font-serif text-lg font-semibold text-[#141413]">
            {transfers.length}{' '}
            {transfers.length === 1 ? 'Transfer' : 'Transfers'} to Settle{' '}
            {tripName}
          </h3>
          <p className="text-xs text-[#141413]/60">
            Minimum-transfer settlement path computed from current net balances.
          </p>
        </div>
        <span className="rounded-[6px] border border-[#E6E4DD] bg-[#F3F1EA] px-2.5 py-1 text-xs font-semibold text-[#141413]/75">
          UPI & Mark-Paid flows unlock in Phase 5
        </span>
      </div>

      <div className="divide-y divide-[#E6E4DD]">
        {transfers.map((transfer) => {
          const fromName = nameMap.get(transfer.fromParticipantId) ?? 'Member'
          const toName = nameMap.get(transfer.toParticipantId) ?? 'Member'
          return (
            <div
              key={`${transfer.fromParticipantId}-${transfer.toParticipantId}`}
              className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-[#141413]">
                <span>{fromName}</span>
                <ArrowRight className="size-4 text-[#141413]/50" />
                <span>{toName}</span>
              </div>
              <span className="font-serif text-lg font-bold text-[#141413] tabular-nums">
                {formatPaiseToINR(transfer.amountPaise)}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
