import { useRef } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { CheckCircle2 } from 'lucide-react'
import {
  computeSettlementProgress,
  formatPaiseToINR,
} from '../../../../shared/math'
import { RollingCurrency } from '@/components/kiska/motion/RollingCurrency'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import type { WorkspaceSettlement, WorkspaceTransfer } from '@/lib/types'

interface HeroKpiStripProps {
  totalTripSpendPaise: number
  expenseCount: number
  participantCount: number
  remainingTransfersCount: number
  transfers: ReadonlyArray<WorkspaceTransfer>
  settlements: ReadonlyArray<WorkspaceSettlement>
  currentParticipantId?: string
}

export function HeroKpiStrip({
  totalTripSpendPaise,
  expenseCount,
  participantCount,
  remainingTransfersCount,
  transfers,
  settlements,
  currentParticipantId,
}: HeroKpiStripProps) {
  const reducedMotion = usePrefersReducedMotion()
  const barScopeRef = useRef<HTMLDivElement | null>(null)
  const settledBarRef = useRef<HTMLDivElement | null>(null)
  const owedBarRef = useRef<HTMLDivElement | null>(null)

  const progress = computeSettlementProgress(
    transfers,
    settlements,
    currentParticipantId,
  )
  const isSettled = remainingTransfersCount === 0 && expenseCount > 0
  const settledWidthPct = isSettled ? 100 : progress.settledPercent
  const owedWidthPct = isSettled ? 0 : progress.yourOwedPercent

  useGSAP(
    () => {
      if (!settledBarRef.current || !owedBarRef.current) return
      const settledTarget = `${settledWidthPct.toFixed(2)}%`
      const owedTarget = `${owedWidthPct.toFixed(2)}%`

      if (reducedMotion) {
        gsap.set(settledBarRef.current, { width: settledTarget })
        gsap.set(owedBarRef.current, { width: owedTarget })
      } else {
        gsap.to(settledBarRef.current, {
          width: settledTarget,
          duration: 0.4,
          ease: 'power3.out',
        })
        gsap.to(owedBarRef.current, {
          width: owedTarget,
          duration: 0.4,
          ease: 'power3.out',
        })
      }
    },
    { scope: barScopeRef, dependencies: [settledWidthPct, owedWidthPct, reducedMotion] },
  )

  return (
    <section
      aria-label="Trip cost summary"
      className="flex flex-col gap-4 border-b border-[#E6E4DD] pb-6"
    >
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div className="flex flex-col gap-2">
          <span className="label-kicker">Total trip cost</span>
          <RollingCurrency
            data-testid="hero-total-spend"
            paise={totalTripSpendPaise}
            variant="hero"
            className="font-serif text-4xl font-normal leading-none tracking-[-0.03em] text-[#141413] sm:text-5xl sm:font-medium"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted tabular-nums">
          <span>
            {expenseCount} {expenseCount === 1 ? 'expense' : 'expenses'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {participantCount} {participantCount === 1 ? 'friend' : 'friends'}
          </span>
          <span aria-hidden="true">·</span>
          {isSettled ? (
            <span className="inline-flex items-center gap-1 font-medium text-[#0F6E4A]">
              <CheckCircle2 className="size-4" strokeWidth={1.5} />
              <span>All payments settled</span>
            </span>
          ) : (
            <span className="font-medium text-[#141413]">
              {remainingTransfersCount}{' '}
              {remainingTransfersCount === 1 ? 'payment left' : 'payments left'}
            </span>
          )}
        </div>
      </div>

      {expenseCount > 0 && (
        <div ref={barScopeRef} className="flex flex-col gap-2">
          <div
            data-testid="settlement-progress-bar"
            role="progressbar"
            aria-label="Settlement progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(settledWidthPct)}
            className="flex h-1.5 w-full overflow-hidden rounded-sm bg-[#E6E4DD]"
          >
            <div
              ref={settledBarRef}
              data-testid="settlement-progress-settled"
              className="h-full bg-[#0F6E4A]"
              style={{ width: `${settledWidthPct.toFixed(2)}%` }}
            />
            <div
              ref={owedBarRef}
              className="h-full bg-[#C2412D]/60"
              style={{ width: `${owedWidthPct.toFixed(2)}%` }}
            />
          </div>

          <div
            data-testid="settlement-progress-caption"
            className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted tabular-nums"
          >
            <span>
              {isSettled
                ? 'All payments settled'
                : `${formatPaiseToINR(progress.settledPaise)} of ${formatPaiseToINR(progress.totalPoolPaise)} settled`}
            </span>
            {progress.yourRemainingPaise > 0 && !isSettled && (
              <span className="font-medium text-[#C2412D]">
                You owe {formatPaiseToINR(progress.yourRemainingPaise)}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
