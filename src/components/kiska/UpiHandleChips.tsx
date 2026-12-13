import {
  classifyUpiHandle,
  resolveUpiNumberToVpa,
} from '../../../shared/math'

const INPUT_SUFFIX_HANDLES = [
  'ybl',
  'oksbi',
  'okaxis',
  'okicici',
  'okhdfcbank',
  'upi',
] as const

interface UpiHandleChipsProps {
  value: string
  onSelect: (nextValue: string) => void
}

/**
 * Optional 1-tap @handle suffix chips shown when the user enters an 8-10 digit
 * UPI number without a bank handle.
 */
export function UpiHandleChips({ value, onSelect }: UpiHandleChipsProps) {
  if (value.includes('@')) return null
  const classified = classifyUpiHandle(value)
  if (classified.kind !== 'upi_number') return null

  return (
    <div
      data-testid="upi-input-handle-chips"
      className="flex flex-wrap items-center gap-1.5 pt-0.5"
    >
      <span className="text-[11px] font-semibold text-[#141413]/60">
        Append handle (optional):
      </span>
      {INPUT_SUFFIX_HANDLES.map((handle) => (
        <button
          key={handle}
          type="button"
          onClick={() => onSelect(resolveUpiNumberToVpa(classified.normalized, handle))}
          className="min-h-[44px] min-w-[44px] rounded-[6px] border border-[#E6E4DD] bg-[#F3F1EA] px-2.5 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413]/40 md:min-h-[30px]"
        >
          @{handle}
        </button>
      ))}
    </div>
  )
}
