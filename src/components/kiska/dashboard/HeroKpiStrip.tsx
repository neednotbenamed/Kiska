import { CheckCircle2, ReceiptText, Users } from 'lucide-react'
import { formatPaiseToINR } from '../../../../shared/math'

interface HeroKpiStripProps {
  totalTripSpendPaise: number
  expenseCount: number
  participantCount: number
  remainingTransfersCount: number
}

export function HeroKpiStrip({
  totalTripSpendPaise,
  expenseCount,
  participantCount,
  remainingTransfersCount,
}: HeroKpiStripProps) {
  const isSettled = remainingTransfersCount === 0 && expenseCount > 0

  return (
    <section
      aria-label="Trip cost summary"
      className="flex flex-col justify-between gap-5 border-b border-[#E6E4DD] pb-6 md:flex-row md:items-end"
    >
      <div className="flex flex-col gap-1.5">
        <span className="label-kicker">TOTAL TRIP COST</span>
        <div
          data-testid="hero-total-spend"
          className="font-serif text-3xl font-bold leading-none tracking-tight text-[#141413] tabular-nums sm:text-5xl"
        >
          {formatPaiseToINR(totalTripSpendPaise)}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E4DD] bg-[#F3F1EA] px-3 py-1.5 text-xs font-semibold text-[#141413] tabular-nums">
          <ReceiptText className="size-3.5 text-[#141413]/70" />
          {expenseCount} {expenseCount === 1 ? 'Expense' : 'Expenses'}
        </span>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E4DD] bg-[#F3F1EA] px-3 py-1.5 text-xs font-semibold text-[#141413] tabular-nums">
          <Users className="size-3.5 text-[#141413]/70" />
          {participantCount} {participantCount === 1 ? 'Friend' : 'Friends'}
        </span>

        {isSettled ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#0F6E4A]/20 bg-[#ECF7F2] px-3 py-1.5 text-xs font-semibold text-[#0F6E4A]">
            <CheckCircle2 className="size-3.5" />
            All Settled
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E4DD] bg-[#FFFFFF] px-3 py-1.5 text-xs font-semibold text-[#141413] tabular-nums">
            <span
              className="size-2 rounded-full bg-[#B45309]"
              aria-hidden="true"
            />
            {remainingTransfersCount}{' '}
            {remainingTransfersCount === 1 ? 'Transfer Left' : 'Transfers Left'}
          </span>
        )}
      </div>
    </section>
  )
}
