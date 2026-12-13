import { useRef } from 'react'
import { ChevronRight, Link2, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { formatPaiseToINR } from '../../../../shared/math'
import { Button } from '@/components/ui/button'
import { RollingCurrency } from '@/components/kiska/motion/RollingCurrency'
import { useFriendCardsEntrance } from '@/hooks/useGsapLedgerMotion'
import { buildRoomShareUrl, copyTextToClipboard } from '@/lib/clipboard'
import type { WorkspaceBalance, WorkspaceParticipant } from '@/lib/types'
import { cn } from '@/lib/utils'

interface FriendBalanceGridProps {
  tripCode: string
  participants: WorkspaceParticipant[]
  balances: ReadonlyArray<WorkspaceBalance>
  currentParticipantId?: string
  onSelectParticipant: (participantId: string) => void
  onOpenAddFriend: () => void
}

export function FriendBalanceGrid({
  tripCode,
  participants,
  balances,
  currentParticipantId,
  onSelectParticipant,
  onOpenAddFriend,
}: FriendBalanceGridProps) {
  const gridRef = useRef<HTMLDivElement | null>(null)
  useFriendCardsEntrance(gridRef, tripCode)

  const balanceMap = new Map(balances.map((b) => [b.participantId, b]))

  const handleCopyShareLink = async () => {
    const ok = await copyTextToClipboard(buildRoomShareUrl(tripCode))
    if (ok) {
      toast.success('Copied invite link')
    } else {
      toast.error('Clipboard copy unavailable')
    }
  }

  return (
    <section aria-label="Friend balances" className="flex flex-col gap-4">
      <div
        ref={gridRef}
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      >
        {participants.map((participant) => {
          const bal = balanceMap.get(participant._id)
          const netPaise = bal?.netPaise ?? 0
          const paidPaise = bal?.paidPaise ?? 0
          const sharePaise = bal?.actualSharePaise ?? 0
          const isYou = participant._id === currentParticipantId

          const netColorClass =
            netPaise > 0
              ? 'text-[#0F6E4A]'
              : netPaise < 0
                ? 'text-[#C2412D]'
                : 'text-ink-secondary'

          const statusText =
            netPaise > 0
              ? 'Gets back'
              : netPaise < 0
                ? 'Owes'
                : 'Settled'

          const hasRoleBadges =
            isYou || participant.role === 'host' || !participant.isClaimed
          const roleBadges = (
            <>
              {isYou && (
                <span className="rounded-[6px] bg-[#141413] px-2 py-0.5 text-xs font-medium text-[#FFFFFF]">
                  You
                </span>
              )}
              {participant.role === 'host' && (
                <span className="rounded-[6px] border border-[#E6E4DD] bg-[#F3F1EA] px-2 py-0.5 text-xs font-medium text-ink-secondary">
                  Host
                </span>
              )}
              {!participant.isClaimed && (
                <span className="rounded-[6px] border border-[#E6E4DD] bg-[#FEF3C7] px-2 py-0.5 text-xs font-medium text-[#B45309]">
                  Unclaimed
                </span>
              )}
            </>
          )

          return (
            <button
              key={participant._id}
              type="button"
              data-friend-card
              data-testid={`friend-card-${participant.name.toLowerCase()}`}
              onClick={() => onSelectParticipant(participant._id)}
              className={cn(
                'group flex h-full min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-[12px] border border-[#E6E4DD] bg-[#FFFFFF] p-4 text-left transition-colors hover:border-[#C9C6BC] sm:gap-4 sm:p-5',
                isYou && 'border-t-2 border-t-[#141413]',
              )}
            >
              <div className="flex w-full flex-col gap-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="truncate font-serif text-base font-semibold text-[#141413] sm:text-lg">
                      {participant.name}
                    </h2>
                    {hasRoleBadges && (
                      <div className="mt-1 hidden flex-wrap items-center gap-1 sm:flex">
                        {roleBadges}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1 sm:justify-end">
                    {hasRoleBadges && (
                      <div className="flex flex-wrap items-center gap-1 sm:hidden">
                        {roleBadges}
                      </div>
                    )}
                    <span
                      className={cn(
                        'shrink-0 whitespace-nowrap rounded-[6px] px-2 py-0.5 text-xs font-medium sm:py-1',
                        netPaise > 0
                          ? 'bg-[#ECF7F2] text-[#0F6E4A]'
                          : netPaise < 0
                            ? 'bg-[#FDF1EE] text-[#C2412D]'
                            : 'bg-[#F3F1EA] text-ink-secondary',
                      )}
                    >
                      {statusText}
                    </span>
                  </div>
                </div>

                <RollingCurrency
                  paise={netPaise}
                  showSign
                  variant="card"
                  className={cn(
                    'truncate font-serif text-lg font-semibold tracking-tight sm:text-2xl',
                    netColorClass,
                  )}
                />

                <div className="grid grid-cols-2 gap-2 border-t border-[#E6E4DD] pt-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="text-xs font-medium text-ink-muted">
                      Paid
                    </span>
                    <span className="truncate text-xs font-medium text-[#141413] tabular-nums sm:text-sm">
                      {formatPaiseToINR(paidPaise)}
                    </span>
                  </div>
                  <div className="flex min-w-0 flex-col">
                    <span className="text-xs font-medium text-ink-muted">
                      Share
                    </span>
                    <span className="truncate text-xs font-medium text-[#141413] tabular-nums sm:text-sm">
                      {formatPaiseToINR(sharePaise)}
                    </span>
                  </div>
                </div>
              </div>

              <span className="inline-flex w-full items-center justify-end gap-1 text-xs font-medium text-ink-muted transition-colors group-hover:text-[#141413]">
                <span>Breakdown</span>
                <ChevronRight className="size-4" strokeWidth={1.5} />
              </span>
            </button>
          )
        })}
      </div>

      {participants.length === 1 && (
        <div className="flex flex-col justify-between gap-3 rounded-[12px] border border-[#E6E4DD] bg-[#F3F1EA] p-4 sm:flex-row sm:items-center">
          <div>
            <p className="font-serif text-base font-semibold text-[#141413]">
              Invite or add your trip group
            </p>
            <p className="text-xs text-ink-secondary">
              Share the room link so friends can join with a 4-digit PIN, or add them manually
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleCopyShareLink}
              className="min-h-[44px] rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] px-4 text-xs font-medium text-[#141413]"
            >
              <Link2 className="mr-2 size-4" strokeWidth={1.5} />
              Copy Share Link
            </Button>
            <Button
              type="button"
              onClick={onOpenAddFriend}
              className="min-h-[44px] rounded-[8px] bg-[#141413] px-4 text-xs font-medium text-[#FFFFFF]"
            >
              <UserPlus className="mr-2 size-4" strokeWidth={1.5} />
              Add Friend Manually
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}
