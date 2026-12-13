import { useMemo, useRef, useState } from 'react'
import { useMutation } from 'convex/react'
import { ArrowRight, CheckCircle2, Copy, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { formatPaiseToINR } from '../../../../shared/math'
import { api } from '../../../../convex/_generated/api'
import { Button } from '@/components/ui/button'
import { RollingLabelButton } from '@/components/kiska/motion/RollingLabelButton'
import {
  MarkPaidSheet,
  type MarkPaidIntent,
} from '@/components/kiska/settlements/MarkPaidSheet'
import {
  TransferCard,
  type TransferRole,
} from '@/components/kiska/settlements/TransferCard'
import {
  UpiQrModal,
  type UpiModalIntent,
} from '@/components/kiska/settlements/UpiQrModal'
import { useSettledReveal } from '@/hooks/useGsapLedgerMotion'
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
  const settledRef = useRef<HTMLDivElement | null>(null)
  const isAllSettled = hasExpenses && transfers.length === 0
  useSettledReveal(settledRef, isAllSettled)

  const [qrState, setQrState] = useState<{
    transfer: WorkspaceTransfer
    intent: UpiModalIntent
  } | null>(null)
  const [markPaidState, setMarkPaidState] = useState<{
    transfer: WorkspaceTransfer
    intent: MarkPaidIntent
  } | null>(null)
  const [undoingId, setUndoingId] = useState<string | null>(null)

  const canEdit = Boolean(currentParticipant && sessionToken)

  const participantMap = useMemo(
    () =>
      new Map<string, WorkspaceParticipant>(
        participants.map((p) => [p._id, p]),
      ),
    [participants],
  )

  const partitioned = useMemo(() => {
    const activeId = currentParticipant?._id
    if (!activeId) {
      return {
        youOwe: [] as WorkspaceTransfer[],
        owedToYou: [] as WorkspaceTransfer[],
        other: [...transfers],
      }
    }

    const youOwe: WorkspaceTransfer[] = []
    const owedToYou: WorkspaceTransfer[] = []
    const other: WorkspaceTransfer[] = []

    for (const transfer of transfers) {
      if (transfer.fromParticipantId === activeId) {
        youOwe.push(transfer)
      } else if (transfer.toParticipantId === activeId) {
        owedToYou.push(transfer)
      } else {
        other.push(transfer)
      }
    }

    return { youOwe, owedToYou, other }
  }, [transfers, currentParticipant?._id])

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
    return ok
  }

  const handleCopyReminder = async (transfer: WorkspaceTransfer) => {
    const fromName =
      participantMap.get(transfer.fromParticipantId)?.name ?? 'Member'
    const toName = participantMap.get(transfer.toParticipantId)?.name ?? 'Member'
    const amount = formatPaiseToINR(transfer.amountPaise)
    const shareUrl = buildRoomShareUrl(tripCode)
    const ok = await copyTextToClipboard(
      `${fromName} owes ${toName} ${amount} for ${tripName}. Settle in Kiska: ${shareUrl}`,
    )
    if (ok) {
      toast.success(`Copied reminder for ${fromName}`)
    } else {
      toast.error('Clipboard copy unavailable')
    }
    return ok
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

  const renderBucket = (params: {
    testId: string
    title: string
    helperNote?: string
    items: ReadonlyArray<WorkspaceTransfer>
    role: TransferRole
  }) => {
    if (params.items.length === 0) return null
    return (
      <div data-testid={params.testId} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="label-kicker">
            {params.title} ({String(params.items.length)})
          </h3>
          {params.helperNote && (
            <span className="text-xs text-ink-muted">{params.helperNote}</span>
          )}
        </div>

        <div className="divide-y divide-[#E6E4DD] overflow-hidden rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF]">
          {params.items.map((transfer) => (
            <TransferCard
              key={`${transfer.fromParticipantId}-${transfer.toParticipantId}`}
              transfer={transfer}
              role={params.role}
              fromParticipant={participantMap.get(transfer.fromParticipantId)}
              toParticipant={participantMap.get(transfer.toParticipantId)}
              canEdit={canEdit}
              onOpenQr={(t, intent) => setQrState({ transfer: t, intent })}
              onOpenMarkPaid={(t, intent) =>
                setMarkPaidState({ transfer: t, intent })
              }
              onCopyReminder={handleCopyReminder}
            />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Minimum Transfers Section */}
      <section aria-label="Minimum transfers" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="label-kicker">
            Minimum transfers ({String(transfers.length)})
          </h2>

          <RollingLabelButton
            idleLabel="Copy WhatsApp Summary"
            copiedLabel="Copied"
            idleIcon={<Copy className="size-4 text-ink-muted" strokeWidth={1.5} />}
            onAction={handleCopySummary}
            className="border border-[#E6E4DD] bg-[#FFFFFF] px-4 text-[#141413] hover:bg-[#F3F1EA]"
          />
        </div>

        {!hasExpenses && transfers.length === 0 ? (
          <div className="rounded-[12px] border border-dashed border-[#E6E4DD] bg-[#FFFFFF] px-6 py-12 text-center">
            <h3 className="font-serif text-xl font-semibold text-[#141413]">
              No expenses to settle yet
            </h3>
            <p className="mx-auto mt-2 max-w-[44ch] text-sm text-ink-secondary">
              Log your first meal, cab, or itemized bill to calculate minimum transfers across the group.
            </p>
            <Button
              type="button"
              onClick={onSwitchToLedger}
              className="mt-5 min-h-[44px] rounded-[8px] bg-[#141413] px-5 text-sm font-medium text-[#FFFFFF]"
            >
              View Expenses Ledger
            </Button>
          </div>
        ) : transfers.length === 0 ? (
          <div
            ref={settledRef}
            data-testid="all-settled-state"
            className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] px-6 py-10 text-center"
          >
            <div
              data-settled-badge
              className="mx-auto flex size-12 items-center justify-center rounded-[12px] bg-[#ECF7F2] text-[#0F6E4A]"
            >
              <CheckCircle2 className="size-5" strokeWidth={1.5} />
            </div>
            <h3 className="mt-3 font-serif text-xl font-semibold text-[#141413]">
              All settled
            </h3>
            <p className="mt-1 text-sm font-medium text-[#0F6E4A] tabular-nums">
              ₹0.00 remaining across all friends
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            {renderBucket({
              testId: 'section-you-owe',
              title: 'You owe',
              items: partitioned.youOwe,
              role: 'pay',
            })}
            {renderBucket({
              testId: 'section-owed-to-you',
              title: 'Owed to you',
              items: partitioned.owedToYou,
              role: 'receive',
            })}
            {renderBucket({
              testId: 'section-other-transfers',
              title: currentParticipant
                ? 'Other group transfers'
                : 'All group transfers',
              helperNote: currentParticipant
                ? 'Between other trip members'
                : 'Sign in as a friend to pay or record repayments',
              items: partitioned.other,
              role: 'other',
            })}
          </div>
        )}
      </section>

      {/* Settlement History Section */}
      <section aria-label="Settlement history" className="flex flex-col gap-3">
        <h2 className="label-kicker">
          Settlement history ({String(settlements.length)})
        </h2>

        {settlements.length === 0 ? (
          <div className="rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] px-6 py-8 text-center">
            <p className="text-sm text-ink-secondary">
              No repayments recorded yet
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
                      <span className="flex items-center gap-2 font-serif text-base font-semibold text-[#141413]">
                        <span>{fromName}</span>
                        <ArrowRight
                          className="size-4 text-ink-muted"
                          strokeWidth={1.5}
                          aria-hidden="true"
                        />
                        <span>{toName}</span>
                      </span>

                      {settlement.note && (
                        <span className="rounded-[6px] border border-[#E6E4DD] bg-[#F3F1EA] px-2 py-0.5 text-xs font-medium text-ink-secondary">
                          {settlement.note}
                        </span>
                      )}
                    </div>

                    <p className="mt-1 text-xs text-ink-muted tabular-nums">
                      {formatTimestamp(settlement.paidAt)} · Logged by{' '}
                      {loggerName}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 sm:justify-end">
                    <span className="font-serif text-lg font-semibold text-[#0F6E4A] tabular-nums">
                      {formatPaiseToINR(settlement.amountPaise)}
                    </span>

                    <Button
                      type="button"
                      variant="outline"
                      disabled={!canEdit || isUndoing}
                      title={
                        !canEdit
                          ? 'Sign in to undo recorded repayments'
                          : undefined
                      }
                      onClick={() => handleUndoSettlement(settlement)}
                      className={cn(
                        'min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-3 text-xs font-medium md:min-h-[36px]',
                        canEdit
                          ? 'text-[#C2412D] hover:border-[#C2412D] hover:bg-[#FDF1EE]'
                          : 'cursor-not-allowed text-ink-muted',
                      )}
                    >
                      <RotateCcw className="mr-2 size-4" strokeWidth={1.5} />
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
        open={qrState !== null}
        onOpenChange={(open) => {
          if (!open) setQrState(null)
        }}
        intent={qrState?.intent ?? 'pay'}
        tripName={tripName}
        tripCode={tripCode}
        transfer={qrState?.transfer ?? null}
        fromParticipant={
          qrState
            ? (participantMap.get(qrState.transfer.fromParticipantId) ?? null)
            : null
        }
        toParticipant={
          qrState
            ? (participantMap.get(qrState.transfer.toParticipantId) ?? null)
            : null
        }
        onOpenManageFriends={onOpenManageFriends}
      />

      <MarkPaidSheet
        open={markPaidState !== null}
        onOpenChange={(open) => {
          if (!open) setMarkPaidState(null)
        }}
        intent={markPaidState?.intent ?? 'pay'}
        tripCode={tripCode}
        sessionToken={sessionToken}
        transfer={markPaidState?.transfer ?? null}
        fromParticipant={
          markPaidState
            ? (participantMap.get(markPaidState.transfer.fromParticipantId) ??
              null)
            : null
        }
        toParticipant={
          markPaidState
            ? (participantMap.get(markPaidState.transfer.toParticipantId) ??
              null)
            : null
        }
        balances={balances}
      />
    </div>
  )
}
