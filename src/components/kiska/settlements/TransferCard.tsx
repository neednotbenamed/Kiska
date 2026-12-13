import { ArrowRight, Check, QrCode } from 'lucide-react'
import { classifyUpiHandle, formatPaiseToINR } from '../../../../shared/math'
import { Button } from '@/components/ui/button'
import type { WorkspaceParticipant, WorkspaceTransfer } from '@/lib/types'
import { cn } from '@/lib/utils'

interface TransferCardProps {
  transfer: WorkspaceTransfer
  fromParticipant?: WorkspaceParticipant
  toParticipant?: WorkspaceParticipant
  currentParticipantId?: string
  canEdit: boolean
  onPayUpi: (transfer: WorkspaceTransfer) => void
  onMarkPaid: (transfer: WorkspaceTransfer) => void
}

function getUpiSummaryLabel(recipient?: WorkspaceParticipant): string {
  if (!recipient) return 'UPI details unavailable'
  if (recipient.upiId) {
    const classified = classifyUpiHandle(recipient.upiId)
    if (classified.kind === 'vpa') {
      return `UPI ID: ${classified.normalized}`
    }
  }
  if (recipient.upiNumber) {
    const classified = classifyUpiHandle(recipient.upiNumber)
    if (classified.kind === 'upi_number') {
      return `UPI Number: ${classified.normalized}`
    }
  }
  return 'No UPI details saved yet'
}

export function TransferCard({
  transfer,
  fromParticipant,
  toParticipant,
  currentParticipantId,
  canEdit,
  onPayUpi,
  onMarkPaid,
}: TransferCardProps) {
  const fromName = fromParticipant?.name ?? 'Member'
  const toName = toParticipant?.name ?? 'Member'
  const isPayer = currentParticipantId === transfer.fromParticipantId
  const isReceiver = currentParticipantId === transfer.toParticipantId
  const upiSummary = getUpiSummaryLabel(toParticipant)

  return (
    <article
      data-testid={`transfer-row-${fromName.toLowerCase()}-${toName.toLowerCase()}`}
      className="flex flex-col justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5 md:flex-row md:items-center"
    >
      <div className="flex items-start justify-between gap-3 md:min-w-0 md:flex-1">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="flex flex-wrap items-center gap-1.5 font-serif text-base font-semibold text-[#141413] sm:text-lg">
              <span>{fromName}</span>
              <ArrowRight
                className="size-4 shrink-0 text-[#141413]/50"
                aria-hidden="true"
              />
              <span>{toName}</span>
            </h3>

            {isPayer && (
              <span className="rounded-[6px] bg-[#FDF1EE] px-2 py-0.5 text-[11px] font-semibold text-[#C2412D]">
                You owe
              </span>
            )}
            {isReceiver && (
              <span className="rounded-[6px] bg-[#ECF7F2] px-2 py-0.5 text-[11px] font-semibold text-[#0F6E4A]">
                Owed to you
              </span>
            )}
          </div>

          <p className="mt-1 truncate text-xs text-[#141413]/60 tabular-nums">
            {upiSummary}
          </p>
        </div>

        <span className="shrink-0 font-serif text-lg font-bold text-[#141413] tabular-nums md:hidden">
          {formatPaiseToINR(transfer.amountPaise)}
        </span>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between md:justify-end md:gap-4">
        <span className="hidden shrink-0 font-serif text-xl font-bold text-[#141413] tabular-nums md:inline">
          {formatPaiseToINR(transfer.amountPaise)}
        </span>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <Button
            type="button"
            variant="outline"
            onClick={() => onPayUpi(transfer)}
            className="min-h-[44px] rounded-[8px] border-[#141413] bg-[#FFFFFF] px-3.5 text-xs font-semibold text-[#141413] hover:bg-[#F3F1EA]"
          >
            <QrCode className="mr-1.5 size-3.5 shrink-0" />
            <span>Pay via UPI / QR</span>
          </Button>

          <Button
            type="button"
            disabled={!canEdit}
            title={!canEdit ? 'Sign in to mark payments as paid' : undefined}
            onClick={() => onMarkPaid(transfer)}
            className={cn(
              'min-h-[44px] rounded-[8px] px-3.5 text-xs font-semibold',
              canEdit
                ? 'bg-[#141413] text-[#FFFFFF] hover:bg-[#141413]/90'
                : 'cursor-not-allowed bg-[#F3F1EA] text-[#141413]/45',
            )}
          >
            <Check className="mr-1.5 size-3.5 shrink-0" />
            <span>Mark Paid</span>
          </Button>
        </div>
      </div>
    </article>
  )
}
