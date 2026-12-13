import {
  resolveUpiNumberToVpa,
  type UpiHandleClassification,
} from '../../../shared/math'

const INPUT_SUFFIX_HANDLES = [
  'ybl',
  'oksbi',
  'okaxis',
  'okicici',
  'okhdfcbank',
  'upi',
] as const

interface UpiFieldHintProps {
  preview: UpiHandleClassification | null
  onSelect: (nextValue: string) => void
}

/**
 * Unified inline validation feedback and optional @bank suffix chips for
 * UPI ID / 10-digit UPI Number inputs across forms.
 */
export function UpiFieldHint({ preview, onSelect }: UpiFieldHintProps) {
  if (!preview) {
    return (
      <p className="text-xs text-[#141413]/60">
        Full <span className="font-mono">name@handle</span> is used as-is; a 10-digit number auto-maps to <span className="font-mono">@upi</span> for QR codes.
      </p>
    )
  }

  if (preview.kind === 'invalid') {
    return (
      <p className="text-xs font-semibold text-[#C2412D]">{preview.reason}</p>
    )
  }

  if (preview.kind === 'vpa') {
    return (
      <p className="text-xs font-semibold text-[#0F6E4A]">
        Valid UPI ID: {preview.normalized} (used as-is)
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-semibold text-[#0F6E4A] tabular-nums">
        UPI Number: {preview.normalized} · auto-maps to{' '}
        <span className="font-mono">{preview.normalized}@upi</span> for QR codes
      </p>
      <div
        data-testid="upi-input-handle-chips"
        className="flex flex-wrap items-center gap-1.5"
      >
        <span className="text-[11px] font-semibold text-[#141413]/60">
          Or pick bank handle:
        </span>
        {INPUT_SUFFIX_HANDLES.map((handle) => (
          <button
            key={handle}
            type="button"
            onClick={() =>
              onSelect(resolveUpiNumberToVpa(preview.normalized, handle))
            }
            className="min-h-[44px] min-w-[44px] rounded-[6px] border border-[#E6E4DD] bg-[#F3F1EA] px-2.5 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413]/40 md:min-h-[30px]"
          >
            @{handle}
          </button>
        ))}
      </div>
    </div>
  )
}
