import { useRef } from 'react'
import { Trash2 } from 'lucide-react'
import { calculateItemTaxPaise, formatPaiseToINR } from '../../../../shared/math'
import type { Id } from '../../../../convex/_generated/dataModel'
import { Input } from '@/components/ui/input'
import {
  resolveDishGstBps,
  tryParsePositiveRupees,
  type DraftDishRow,
} from '@/components/kiska/expenses/expenseDraft'
import { useExpandReveal } from '@/hooks/useGsapLedgerMotion'
import type { WorkspaceParticipant } from '@/lib/types'
import { cn } from '@/lib/utils'

interface DishDraftRowCardProps {
  dish: DraftDishRow
  index: number
  totalDishes: number
  participants: WorkspaceParticipant[]
  allParticipantIds: Id<'participants'>[]
  animateOnMount: boolean
  onUpdate: (patch: Partial<DraftDishRow>) => void
  onRemove: () => void
  onApplyGstToAll: () => void
  onToggleFriend: (pid: Id<'participants'>) => void
}

export function DishDraftRowCard({
  dish,
  index,
  totalDishes,
  participants,
  allParticipantIds,
  animateOnMount,
  onUpdate,
  onRemove,
  onApplyGstToAll,
  onToggleFriend,
}: DishDraftRowCardProps) {
  const rowRef = useRef<HTMLDivElement | null>(null)
  useExpandReveal(rowRef, dish.localId, animateOnMount)

  const basePaise = tryParsePositiveRupees(dish.baseInput)
  const gstBps = resolveDishGstBps(dish)
  const taxPaise =
    basePaise && gstBps !== null
      ? calculateItemTaxPaise(basePaise, gstBps)
      : null

  return (
    <div
      ref={rowRef}
      data-testid={`dish-row-${String(index)}`}
      className="flex flex-col gap-3 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-ink-muted">
          Dish #{String(index + 1)}
        </span>
        {totalDishes > 1 && (
          <button
            type="button"
            aria-label={`Remove dish ${String(index + 1)}`}
            onClick={onRemove}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-[8px] px-3 text-xs font-medium text-[#C2412D] hover:bg-[#FDF1EE] md:min-h-[36px]"
          >
            <Trash2 className="size-4" strokeWidth={1.5} />
            Remove
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
        <div className="sm:col-span-7">
          <Input
            value={dish.name}
            onChange={(e) => onUpdate({ name: e.target.value })}
            placeholder="Thukpa"
            aria-label={`Dish ${String(index + 1)} name`}
            className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF]"
          />
        </div>
        <div className="sm:col-span-5">
          <Input
            inputMode="decimal"
            value={dish.baseInput}
            onChange={(e) => onUpdate({ baseInput: e.target.value })}
            placeholder="Base ₹ (600)"
            aria-label={`Dish ${String(index + 1)} base amount`}
            className="h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] font-medium tabular-nums"
          />
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {([0, 5, 12, 18, 'custom'] as const).map((preset) => {
              const active = dish.gstPreset === preset
              return (
                <button
                  key={String(preset)}
                  type="button"
                  onClick={() => onUpdate({ gstPreset: preset })}
                  className={cn(
                    'min-h-[44px] min-w-[44px] rounded-[8px] border px-3 text-xs font-medium tabular-nums transition-colors md:min-h-[36px]',
                    active
                      ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                      : 'border-[#E6E4DD] bg-[#F3F1EA] text-[#141413]',
                  )}
                >
                  {preset === 'custom' ? 'Custom' : `${String(preset)}%`}
                </button>
              )
            })}
          </div>

          {totalDishes > 1 && (
            <button
              type="button"
              onClick={onApplyGstToAll}
              className="inline-flex min-h-[44px] items-center px-2 text-xs font-medium text-ink-secondary underline-offset-2 hover:text-[#141413] hover:underline md:min-h-[36px]"
            >
              Apply GST to all
            </button>
          )}
        </div>

        {dish.gstPreset === 'custom' && (
          <Input
            inputMode="decimal"
            value={dish.customGstInput}
            onChange={(e) => onUpdate({ customGstInput: e.target.value })}
            placeholder="Custom GST % (e.g. 2.5)"
            className="h-10 w-44 rounded-[8px] border-[#E6E4DD] bg-[#FAF9F6] text-xs tabular-nums"
          />
        )}

        {basePaise && taxPaise !== null && (
          <p className="text-xs font-medium text-[#B45309] tabular-nums">
            +{formatPaiseToINR(taxPaise)} GST ={' '}
            {formatPaiseToINR(basePaise + taxPaise)}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-ink-secondary">
            Shared by ({dish.assignedIds.length})
          </span>
          <button
            type="button"
            onClick={() => onUpdate({ assignedIds: allParticipantIds })}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] px-2 text-xs font-medium text-ink-secondary underline-offset-2 hover:underline md:min-h-[36px] md:min-w-[36px]"
          >
            All
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          {participants.map((p) => {
            const selected = dish.assignedIds.includes(p._id)
            return (
              <button
                key={p._id}
                type="button"
                onClick={() => onToggleFriend(p._id)}
                className={cn(
                  'min-h-[44px] rounded-[8px] border px-3 text-xs font-medium transition-colors md:min-h-[36px]',
                  selected
                    ? 'border-[#141413] bg-[#141413] text-[#FFFFFF]'
                    : 'border-[#E6E4DD] bg-[#FAF9F6] text-[#141413]',
                )}
              >
                {p.name}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
