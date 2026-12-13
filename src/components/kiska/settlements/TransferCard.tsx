import { ArrowRight, Check, Copy, QrCode } from 'lucide-react'
import { formatPaiseToINR, parseUpiId } from '../../../../shared/math'
import { Button } from '@/components/ui/button'
import { RollingLabelButton } from '@/components/kiska/motion/RollingLabelButton'
import type { WorkspaceParticipant, WorkspaceTransfer } from '@/lib/types'
import { cn } from '@/lib/utils'

export type TransferRole = 'pay' | 'receive' | 'other'

interface TransferCardProps {
  transfer: WorkspaceTransfer
  role: TransferRole
  fromParticipant?: WorkspaceParticipant
  toParticipant?: WorkspaceParticipant
  canEdit: boolean
  onOpenQr: (transfer: WorkspaceTransfer, intent: 'pay' | 'receive') => void
  onOpenMarkPaid: (
    transfer: WorkspaceTransfer,
    intent: 'pay' | 'receive' | 'record',
  ) => void
  onCopyReminder: (transfer: WorkspaceTransfer) => Promise<boolean>
}

function getTransferSubtitle(
  role: TransferRole,
  recipient?: WorkspaceParticipant,
): string {
  const parsed = recipient?.upiId ? parseUpiId(recipient.upiId) : null
  if (role === 'receive') {
    if (!parsed || parsed.status !== 'valid') {
      return 'Add your UPI ID in Friends to display a receive QR'
    }
    return parsed.provider
      ? `Receive via ${parsed.upiId} · ${parsed.provider.label}`
      : `Receive via ${parsed.upiId}`
  }

  if (!parsed || parsed.status !== 'valid') {
    return 'No UPI ID saved yet'
  }
  return parsed.provider
    ? `UPI ID: ${parsed.upiId} · ${parsed.provider.label}`
    : `UPI ID: ${parsed.upiId}`
}

export function TransferCard({
  transfer,
  role,
  fromParticipant,
  toParticipant,
  canEdit,
  onOpenQr,
  onOpenMarkPaid,
  onCopyReminder,
}: TransferCardProps) {
  const fromName = fromParticipant?.name ?? 'Member'
  const toName = toParticipant?.name ?? 'Member'
  const subtitle = getTransferSubtitle(role, toParticipant)

  const amountColorClass =
    role === 'receive'
      ? 'text-[#0F6E4A]'
      : role === 'pay'
        ? 'text-[#C2412D]'
        : 'text-[#141413]'

  return (
    <article
      data-testid={`transfer-row-${fromName.toLowerCase()}-${toName.toLowerCase()}`}
      data-transfer-role={role}
      className="flex flex-col justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5 md:flex-row md:items-center"
    >
      <div className="flex items-start justify-between gap-3 md:min-w-0 md:flex-1">
        <div className="min-w-0">
          <h3 className="flex flex-wrap items-center gap-2 font-serif text-base font-semibold text-[#141413] sm:text-lg">
            <span>{role === 'pay' ? 'You' : fromName}</span>
            <ArrowRight
              className="size-4 shrink-0 text-ink-muted"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{role === 'receive' ? 'You' : toName}</span>
          </h3>

          <p className="mt-1 truncate text-xs text-ink-muted tabular-nums">
            {subtitle}
          </p>
        </div>

        <span
          className={cn(
            'shrink-0 font-serif text-lg font-semibold tabular-nums md:hidden',
            amountColorClass,
          )}
        >
          {formatPaiseToINR(transfer.amountPaise)}
        </span>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between md:justify-end md:gap-4">
        <span
          className={cn(
            'hidden shrink-0 font-serif text-xl font-semibold tabular-nums md:inline',
            amountColorClass,
          )}
        >
          {formatPaiseToINR(transfer.amountPaise)}
        </span>

        {role === 'pay' && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenQr(transfer, 'pay')}
              className="min-h-[44px] rounded-[8px] border-[#141413] bg-[#FFFFFF] px-4 text-xs font-medium text-[#141413] hover:bg-[#F3F1EA]"
            >
              <QrCode className="mr-2 size-4 shrink-0" strokeWidth={1.5} />
              <span>Pay via QR</span>
            </Button>

            <Button
              type="button"
              disabled={!canEdit}
              title={!canEdit ? 'Sign in to record payments' : undefined}
              onClick={() => onOpenMarkPaid(transfer, 'pay')}
              className={cn(
                'min-h-[44px] rounded-[8px] px-4 text-xs font-medium',
                canEdit
                  ? 'bg-[#141413] text-[#FFFFFF] hover:bg-[#141413]/90'
                  : 'cursor-not-allowed bg-[#F3F1EA] text-ink-muted',
              )}
            >
              <Check className="mr-2 size-4 shrink-0" strokeWidth={1.5} />
              <span>Mark Paid</span>
            </Button>
          </div>
        )}

        {role === 'receive' && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenQr(transfer, 'receive')}
              className="min-h-[44px] rounded-[8px] border-[#141413] bg-[#FFFFFF] px-4 text-xs font-medium text-[#141413] hover:bg-[#F3F1EA]"
            >
              <QrCode className="mr-2 size-4 shrink-0" strokeWidth={1.5} />
              <span>Show My QR</span>
            </Button>

            <Button
              type="button"
              disabled={!canEdit}
              title={!canEdit ? 'Sign in to mark received' : undefined}
              onClick={() => onOpenMarkPaid(transfer, 'receive')}
              className={cn(
                'min-h-[44px] rounded-[8px] px-4 text-xs font-medium',
                canEdit
                  ? 'bg-[#141413] text-[#FFFFFF] hover:bg-[#141413]/90'
                  : 'cursor-not-allowed bg-[#F3F1EA] text-ink-muted',
              )}
            >
              <Check className="mr-2 size-4 shrink-0" strokeWidth={1.5} />
              <span>Mark Received</span>
            </Button>
          </div>
        )}

        {role === 'other' && (
          <div
            className={cn(
              'gap-2 sm:flex sm:items-center',
              canEdit ? 'grid grid-cols-2' : 'flex',
            )}
          >
            <RollingLabelButton
              idleLabel="Copy Reminder"
              copiedLabel="Copied"
              idleIcon={<Copy className="size-4 shrink-0 text-ink-muted" strokeWidth={1.5} />}
              onAction={() => onCopyReminder(transfer)}
              className="min-h-[44px] flex-1 border border-[#E6E4DD] bg-[#FFFFFF] px-4 text-[#141413] hover:bg-[#F3F1EA] sm:flex-initial"
            />

            {canEdit && (
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenMarkPaid(transfer, 'record')}
                className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] px-4 text-xs font-medium text-ink-secondary hover:border-[#C9C6BC] hover:bg-[#F3F1EA]"
              >
                <Check className="mr-2 size-4 shrink-0" strokeWidth={1.5} />
                <span>Record</span>
              </Button>
            )}
          </div>
        )}
      </div>
    </article>
  )
}
