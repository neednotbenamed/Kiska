import { useMemo, useState } from 'react'
import { useMutation } from 'convex/react'
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  RotateCcw,
} from 'lucide-react'
import { toast } from 'sonner'
import { formatPaiseToINR } from '../../../../shared/math'
import { api } from '../../../../convex/_generated/api'
import { Button } from '@/components/ui/button'
import { MarkPaidSheet } from '@/components/kiska/settlements/MarkPaidSheet'
import { TransferCard } from '@/components/kiska/settlements/TransferCard'
import { UpiQrModal } from '@/components/kiska/settlements/UpiQrModal'
import { buildRoomShareUrl, copyTextToClipboard } from '@/lib/clipboard'
import { extractErrorMessage, formatTimestamp } from '@/lib/format'
import type {
  WorkspaceBalance,
  WorkspaceParticipant,
  WorkspaceSettlement,
  WorkspaceTransfer,
} from '@/lib/types'
import { cn } from '@/lib/utils'

interface SettleUpPanelProps {
  tripCode: string
  tripName: string
  totalTripSpendPaise: number
  hasExpenses: boolean
  participants: WorkspaceParticipant[]
  balances: ReadonlyArray<WorkspaceBalance>
  transfers: ReadonlyArray<WorkspaceTransfer>
  settlements: WorkspaceSettlement[]
  currentParticipant: WorkspaceParticipant | null
  sessionToken?: string
  onOpenManageFriends: () => void
  onSwitchToLedger: () => void
}

function buildWhatsAppSummary(params: {
  tripName: string
  tripCode: string
  totalTripSpendPaise: number
  transfers: ReadonlyArray<WorkspaceTransfer>
  participantMap: Map<string, WorkspaceParticipant>
}): string {
  const shareUrl = buildRoomShareUrl(params.tripCode)
  const lines = [
    `*${params.tripName}* — Kiska Settlement`,
    `Total Trip Cost: ${formatPaiseToINR(params.totalTripSpendPaise)}`,
    '',
  ]

  if (params.transfers.length === 0) {
    lines.push('All settled — ₹0.00 remaining across all friends.')
  } else {
    lines.push(`Minimum Transfers (${String(params.transfers.length)}):`)
    for (const transfer of params.transfers) {
      const fromName =
        params.participantMap.get(transfer.fromParticipantId)?.name ?? 'Member'
      const toName =
        params.participantMap.get(transfer.toParticipantId)?.name ?? 'Member'
      lines.push(
        `• ${fromName} → ${toName}: ${formatPaiseToINR(transfer.amountPaise)}`,
      )
    }
  }

  lines.push('', `Room Link: ${shareUrl}`)
  return lines.join('\n')
}

export function SettleUpPanel({
  tripCode,
  tripName,
  totalTripSpendPaise,
  hasExpenses,
  participants,
  balances,
  transfers,
  settlements,
  currentParticipant,
  sessionToken,
  onOpenManageFriends,
  onSwitchToLedger,
}: SettleUpPanelProps) {
  const deleteSettlement = useMutation(api.settlements.deleteSettlement)

  const [qrTransfer, setQrTransfer] = useState<WorkspaceTransfer | null>(null)
  const [markPaidTransfer, setMarkPaidTransfer] =
    useState<WorkspaceTransfer | null>(null)
  const [undoingId, setUndoingId] = useState<string | null>(null)

  const canEdit = Boolean(currentParticipant && sessionToken)

  const participantMap = useMemo(
    () => new Map<string, WorkspaceParticipant>(participants.map((p) => [p._id, p])),
    [participants],
  )

  const handleCopySummary = async () => {
    const summary = buildWhatsAppSummary({
      tripName,
      tripCode,
      totalTripSpendPaise,
      transfers,
      participantMap,
    })
    const ok = await copyTextToClipboard(summary)
    if (ok) {
      toast.success('Copied WhatsApp summary')
    } else {
      toast.error('Clipboard copy unavailable')
    }
  }

  const handleUndoSettlement = async (settlement: WorkspaceSettlement) => {
    if (!sessionToken) return
    try {
      setUndoingId(settlement._id)
      await deleteSettlement({
        code: tripCode,
        sessionToken,
        settlementId: settlement._id,
      })
      toast.success(
        `Undid ${formatPaiseToINR(settlement.amountPaise)} settlement`,
      )
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not undo settlement'))
    } finally {
      setUndoingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Minimum Transfers Section */}
      <section aria-label="Minimum transfers" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="label-kicker">
            MINIMUM TRANSFERS ({String(transfers.length)})
          </h2>

          <Button
            type="button"
            variant="outline"
            onClick={handleCopySummary}
            className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3.5 text-xs font-semibold text-[#141413] hover:bg-[#F3F1EA] md:min-h-[36px]"
          >
            <Copy className="mr-1.5 size-3.5" />
            Copy WhatsApp Summary
          </Button>
        </div>

        {!hasExpenses && transfers.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[#E6E4DD] bg-[#FFFFFF] px-6 py-12 text-center">
            <h3 className="font-serif text-xl font-semibold text-[#141413]">
              No expenses to settle yet
            </h3>
            <p className="mx-auto mt-1.5 max-w-[44ch] text-sm text-[#141413]/65">
              Log your first meal, cab, or itemized bill to calculate minimum transfers across the group.
            </p>
            <Button
              type="button"
              onClick={onSwitchToLedger}
              className="mt-5 min-h-[44px] rounded-[8px] bg-[#141413] px-5 text-sm font-semibold text-[#FFFFFF]"
            >
              View Expenses Ledger
            </Button>
          </div>
        ) : transfers.length === 0 ? (
          <div
            data-testid="all-settled-state"
            className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] px-6 py-10 text-center"
          >
            <div className="mx-auto flex size-11 items-center justify-center rounded-full bg-[#ECF7F2] text-[#0F6E4A]">
              <CheckCircle2 className="size-5" />
            </div>
            <h3 className="mt-3 font-serif text-xl font-semibold text-[#141413]">
              All Settled
            </h3>
            <p className="mt-1 text-sm font-semibold text-[#0F6E4A] tabular-nums">
              ₹0.00 remaining across all friends
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E6E4DD] overflow-hidden rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]">
            {transfers.map((transfer) => (
              <TransferCard
                key={`${transfer.fromParticipantId}-${transfer.toParticipantId}`}
                transfer={transfer}
                fromParticipant={participantMap.get(transfer.fromParticipantId)}
                toParticipant={participantMap.get(transfer.toParticipantId)}
                currentParticipantId={currentParticipant?._id}
                canEdit={canEdit}
                onPayUpi={setQrTransfer}
                onMarkPaid={setMarkPaidTransfer}
              />
            ))}
          </div>
        )}
      </section>

      {/* Settlement History Section */}
      <section aria-label="Settlement history" className="flex flex-col gap-3">
        <h2 className="label-kicker">
          SETTLEMENT HISTORY ({String(settlements.length)})
        </h2>

        {settlements.length === 0 ? (
          <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] px-6 py-8 text-center">
            <p className="text-sm text-[#141413]/65">
              No repayments recorded yet.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#E6E4DD] overflow-hidden rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]">
            {settlements.map((settlement) => {
              const fromName =
                participantMap.get(settlement.fromParticipantId)?.name ??
                'Member'
              const toName =
                participantMap.get(settlement.toParticipantId)?.name ?? 'Member'
              const loggerName =
                participantMap.get(settlement.createdById)?.name ?? 'Member'
              const isUndoing = undoingId === settlement._id

              return (
                <article
                  key={settlement._id}
                  data-testid="settlement-history-row"
                  className="flex flex-col justify-between gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-6"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex items-center gap-1.5 font-serif text-base font-semibold text-[#141413]">
                        <span>{fromName}</span>
                        <ArrowRight
                          className="size-3.5 text-[#141413]/50"
                          aria-hidden="true"
                        />
                        <span>{toName}</span>
                      </span>

                      {settlement.note && (
                        <span className="rounded-[6px] border border-[#E6E4DD] bg-[#F3F1EA] px-2 py-0.5 text-[11px] font-semibold text-[#141413]/80">
                          {settlement.note}
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-xs text-[#141413]/60 tabular-nums">
                      {formatTimestamp(settlement.paidAt)} · Logged by{' '}
                      {loggerName}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span className="font-serif text-lg font-bold text-[#0F6E4A] tabular-nums">
                      {formatPaiseToINR(settlement.amountPaise)}
                    </span>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={!canEdit || isUndoing}
                      title={
                        !canEdit ? 'Sign in to undo recorded repayments' : undefined
                      }
                      onClick={() => handleUndoSettlement(settlement)}
                      className={cn(
                        'min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-semibold md:min-h-[36px]',
                        canEdit
                          ? 'text-[#C2412D] hover:border-[#C2412D]/40 hover:bg-[#FDF1EE]'
                          : 'cursor-not-allowed text-[#141413]/40',
                      )}
                    >
                      <RotateCcw className="mr-1.5 size-3.5" />
                      {isUndoing ? 'Undoing...' : 'Undo'}
                    </Button>
                  </div>
                </article>
              )
            })}
          </div>
        )}
      </section>

      <UpiQrModal
        open={qrTransfer !== null}
        onOpenChange={(open) => {
          if (!open) setQrTransfer(null)
        }}
        tripName={tripName}
        tripCode={tripCode}
        transfer={qrTransfer}
        fromParticipant={
          qrTransfer
            ? (participantMap.get(qrTransfer.fromParticipantId) ?? null)
            : null
        }
        toParticipant={
          qrTransfer
            ? (participantMap.get(qrTransfer.toParticipantId) ?? null)
            : null
        }
        currentParticipantId={currentParticipant?._id}
        onOpenManageFriends={onOpenManageFriends}
      />

      <MarkPaidSheet
        open={markPaidTransfer !== null}
        onOpenChange={(open) => {
          if (!open) setMarkPaidTransfer(null)
        }}
        tripCode={tripCode}
        sessionToken={sessionToken}
        transfer={markPaidTransfer}
        fromParticipant={
          markPaidTransfer
            ? (participantMap.get(markPaidTransfer.fromParticipantId) ?? null)
            : null
        }
        toParticipant={
          markPaidTransfer
            ? (participantMap.get(markPaidTransfer.toParticipantId) ?? null)
            : null
        }
        balances={balances}
      />
    </div>
  )
}
