import { useState } from 'react'
import { useMutation } from 'convex/react'
import { ArrowRight } from 'lucide-react'
import { toast } from 'sonner'
import {
  formatPaiseToINR,
  MathValidationError,
  parseRupeesToPaise,
  splitAmountPaise,
} from '../../../../shared/math'
import { api } from '../../../../convex/_generated/api'
import type { Id } from '../../../../convex/_generated/dataModel'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ResponsiveSheet } from '@/components/kiska/ResponsiveSheet'
import { extractErrorMessage, paiseToInputString } from '@/lib/format'
import type {
  WorkspaceBalance,
  WorkspaceParticipant,
  WorkspaceTransfer,
} from '@/lib/types'

export type MarkPaidIntent = 'pay' | 'receive' | 'record'

interface MarkPaidSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  intent: MarkPaidIntent
  tripCode: string
  sessionToken?: string
  transfer: WorkspaceTransfer | null
  fromParticipant: WorkspaceParticipant | null
  toParticipant: WorkspaceParticipant | null
  balances: ReadonlyArray<WorkspaceBalance>
}

export function MarkPaidSheet(props: MarkPaidSheetProps) {
  if (!props.open || !props.transfer) return null

  const formKey = `${props.intent}-${props.transfer.fromParticipantId}-${props.transfer.toParticipantId}-${String(props.transfer.amountPaise)}`
  return <MarkPaidSheetInner key={formKey} {...props} transfer={props.transfer} />
}

function MarkPaidSheetInner({
  open,
  onOpenChange,
  intent,
  tripCode,
  sessionToken,
  transfer,
  fromParticipant,
  toParticipant,
  balances,
}: MarkPaidSheetProps & { transfer: WorkspaceTransfer }) {
  const recordSettlement = useMutation(api.settlements.recordSettlement)

  const [amountDraft, setAmountDraft] = useState(() =>
    paiseToInputString(transfer.amountPaise),
  )
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const fromName = fromParticipant?.name ?? 'Member'
  const toName = toParticipant?.name ?? 'Member'

  const sheetTitle =
    intent === 'pay'
      ? `Record Payment to ${toName}`
      : intent === 'receive'
        ? `Mark Received from ${fromName}`
        : `Record Settlement (${fromName} → ${toName})`

  const submitLabel =
    intent === 'receive'
      ? 'Mark Received'
      : intent === 'pay'
        ? 'Record Payment'
        : 'Record Repayment'

  const senderBalance = balances.find(
    (b) => b.participantId === transfer.fromParticipantId,
  )
  const receiverBalance = balances.find(
    (b) => b.participantId === transfer.toParticipantId,
  )
  const maxAllowedPaise =
    senderBalance && receiverBalance
      ? Math.max(
          0,
          Math.min(-senderBalance.netPaise, receiverBalance.netPaise),
        )
      : transfer.amountPaise

  const halfPaise =
    transfer.amountPaise >= 2
      ? (splitAmountPaise(transfer.amountPaise, ['half', 'rest'], 'half')[0]
          ?.amountPaise ?? 0)
      : 0

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!sessionToken) {
      setError('Sign in to record a repayment')
      return
    }

    let amountPaise: number
    try {
      amountPaise = parseRupeesToPaise(amountDraft)
    } catch (err) {
      if (err instanceof MathValidationError) {
        setError(
          err.code === 'EMPTY_INPUT'
            ? 'Enter a repayment amount'
            : 'Enter a valid positive rupee amount (up to 2 decimals)',
        )
      } else {
        setError('Enter a valid positive rupee amount')
      }
      return
    }

    if (amountPaise <= 0) {
      setError('Repayment amount must be greater than ₹0.00')
      return
    }

    if (amountPaise > maxAllowedPaise) {
      setError(
        `Amount exceeds maximum settleable balance of ${formatPaiseToINR(maxAllowedPaise)}`,
      )
      return
    }

    try {
      setSaving(true)
      await recordSettlement({
        code: tripCode,
        sessionToken,
        fromParticipantId: transfer.fromParticipantId as Id<'participants'>,
        toParticipantId: transfer.toParticipantId as Id<'participants'>,
        amountPaise,
        note: note.trim() ? note.trim() : undefined,
      })
      toast.success(
        `Recorded ${formatPaiseToINR(amountPaise)} from ${fromName} to ${toName}`,
      )
      onOpenChange(false)
    } catch (err) {
      setError(extractErrorMessage(err, 'Could not record repayment'))
    } finally {
      setSaving(false)
    }
  }

  const footerContent = (
    <div className="flex flex-col gap-3">
      {error && (
        <p
          role="alert"
          data-testid="mark-paid-error"
          className="rounded-[8px] border border-[#C2412D]/25 bg-[#FDF1EE] px-3 py-2 text-xs font-medium text-[#C2412D]"
        >
          {error}
        </p>
      )}
      <Button
        type="submit"
        form="kiska-mark-paid-form"
        disabled={saving}
        className="min-h-[44px] w-full rounded-[8px] bg-[#141413] text-sm font-medium text-[#FFFFFF] hover:bg-[#141413]/90"
      >
        {saving ? 'Recording...' : submitLabel}
      </Button>
    </div>
  )

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={sheetTitle}
      description="Record a full or partial repayment without changing Total trip cost"
      footer={footerContent}
      desktopMaxWidthClass="md:max-w-[460px]"
    >
      <form
        id="kiska-mark-paid-form"
        onSubmit={handleSubmit}
        className="flex flex-col gap-5"
      >
        <div className="flex items-center justify-between gap-3 rounded-[12px] border border-[#E6E4DD] bg-[#FAF9F6] p-4">
          <div className="flex items-center gap-2 font-serif text-base font-semibold text-[#141413]">
            <span>{fromName}</span>
            <ArrowRight
              className="size-4 text-ink-muted"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <span>{toName}</span>
          </div>

          <div className="text-right">
            <span className="block text-xs font-medium text-ink-muted">
              Remaining
            </span>
            <span className="font-serif text-base font-semibold text-[#141413] tabular-nums">
              {formatPaiseToINR(maxAllowedPaise)}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="mark-paid-amount" className="text-xs font-medium">
            Amount Paid (₹)
          </Label>
          <Input
            id="mark-paid-amount"
            inputMode="decimal"
            value={amountDraft}
            onChange={(e) => {
              setAmountDraft(e.target.value)
              if (error) setError(null)
            }}
            placeholder={paiseToInputString(transfer.amountPaise)}
            className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-serif text-lg font-semibold tabular-nums"
          />

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setAmountDraft(paiseToInputString(transfer.amountPaise))
                if (error) setError(null)
              }}
              className="min-h-[44px] rounded-[8px] border border-[#E6E4DD] bg-[#F3F1EA] px-3 text-xs font-medium text-[#141413] transition-colors hover:border-[#C9C6BC] md:min-h-[36px]"
            >
              Full Amount ({formatPaiseToINR(transfer.amountPaise)})
            </button>

            {halfPaise > 0 && (
              <button
                type="button"
                onClick={() => {
                  setAmountDraft(paiseToInputString(halfPaise))
                  if (error) setError(null)
                }}
                className="min-h-[44px] rounded-[8px] border border-[#E6E4DD] bg-[#F3F1EA] px-3 text-xs font-medium text-[#141413] transition-colors hover:border-[#C9C6BC] md:min-h-[36px]"
              >
                50% ({formatPaiseToINR(halfPaise)})
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="mark-paid-note" className="text-xs font-medium">
            Payment Note (Optional)
          </Label>
          <Input
            id="mark-paid-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="GPay, Cash, PhonePe"
            maxLength={120}
            className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF]"
          />
        </div>
      </form>
    </ResponsiveSheet>
  )
}
