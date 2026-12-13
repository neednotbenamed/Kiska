import {
  detectUpiProvider,
  resolveUpiNumberToVpa,
  UPI_HANDLE_DIRECTORY,
  type UpiHandleClassification,
} from '../../../shared/math'

const QUICK_ATTACH_HANDLES = [
  'ybl',
  'kotak',
  'ptyes',
  'upi',
  'oksbi',
  'okicici',
  'okhdfcbank',
  'sbi',
  'hdfcbank',
  'icici',
] as const

const APP_HANDLES = UPI_HANDLE_DIRECTORY.filter((e) => e.category === 'app')
const BANK_HANDLES = UPI_HANDLE_DIRECTORY.filter((e) => e.category === 'bank')

interface UpiFieldHintProps {
  preview: UpiHandleClassification | null
  onSelect: (nextValue: string) => void
}

/**
 * Unified inline validation feedback, provider detection badge, and
 * quick-attach bank/app handles for UPI ID inputs across forms.
 */
export function UpiFieldHint({ preview, onSelect }: UpiFieldHintProps) {
  if (!preview) {
    return (
      <p className="text-xs text-[#141413]/60">
        Paste your exact UPI ID from GPay/PhonePe/Paytm/Kotak (e.g.{' '}
        <span className="font-mono">name@oksbi</span>,{' '}
        <span className="font-mono">name@kotak</span>,{' '}
        <span className="font-mono">9876543210@ybl</span>) for instant QR scanning.
      </p>
    )
  }

  if (preview.kind === 'invalid') {
    return (
      <p className="text-xs font-semibold text-[#C2412D]">{preview.reason}</p>
    )
  }

  if (preview.kind === 'vpa') {
    const provider = detectUpiProvider(preview.normalized)
    return (
      <p
        data-testid="upi-input-provider-tag"
        className="text-xs font-semibold text-[#0F6E4A]"
      >
        {provider
          ? `${provider.label} · QR ready (${preview.normalized})`
          : `UPI ID: ${preview.normalized} · QR ready`}
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-1.5">
      <p className="text-xs font-semibold text-[#0F6E4A] tabular-nums">
        UPI Number: {preview.normalized} · attaches @ybl by default for QR, or pick your handle:
      </p>
      <div
        data-testid="upi-input-handle-chips"
        className="flex flex-wrap items-center gap-1.5"
      >
        {QUICK_ATTACH_HANDLES.map((handle) => (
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

        <select
          aria-label="More UPI bank handles"
          value=""
          onChange={(e) => {
            const handle = e.target.value
            if (!handle) return
            onSelect(resolveUpiNumberToVpa(preview.normalized, handle))
          }}
          className="h-11 rounded-[6px] border border-[#E6E4DD] bg-[#FFFFFF] px-2 text-xs font-semibold text-[#141413] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141413] md:h-[30px]"
        >
          <option value="">More banks…</option>
          <optgroup label="UPI Apps">
            {APP_HANDLES.map((entry) => (
              <option key={entry.handle} value={entry.handle}>
                @{entry.handle} — {entry.label}
              </option>
            ))}
          </optgroup>
          <optgroup label="Banks">
            {BANK_HANDLES.map((entry) => (
              <option key={entry.handle} value={entry.handle}>
                @{entry.handle} — {entry.label}
              </option>
            ))}
          </optgroup>
        </select>
      </div>
    </div>
  )
}
