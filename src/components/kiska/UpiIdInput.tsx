import { useMemo } from 'react'
import {
  parseUpiId,
  UPI_HANDLE_DIRECTORY,
} from '../../../shared/math'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

const APP_HANDLES = UPI_HANDLE_DIRECTORY.filter((e) => e.category === 'app')
const BANK_HANDLES = UPI_HANDLE_DIRECTORY.filter((e) => e.category === 'bank')

interface UpiIdInputProps {
  id: string
  label?: string
  optional?: boolean
  value: string
  onChange: (nextValue: string) => void
  submitError?: string | null
  inputClassName?: string
}

/**
 * Reusable strict-VPA input: auto-extracts `pa` from pasted `upi://pay?pa=...`
 * links, surfaces a grouped Bank & App Extension dropdown only when a prefix
 * lacks `@handle`, and displays a recognized provider badge when valid.
 */
export function UpiIdInput({
  id,
  label = 'UPI ID',
  optional = false,
  value,
  onChange,
  submitError,
  inputClassName,
}: UpiIdInputProps) {
  const parsed = useMemo(() => parseUpiId(value), [value])

  const handleInputChange = (raw: string) => {
    const trimmed = raw.trim()
    if (/^upi:\/\//i.test(trimmed)) {
      const extracted = parseUpiId(trimmed)
      if (extracted.status === 'valid') {
        onChange(extracted.upiId)
        return
      }
    }
    onChange(raw)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id} className="text-xs font-semibold text-[#141413] sm:text-sm">
        {label}{' '}
        {optional && (
          <span className="font-normal text-[#141413]/60">(optional)</span>
        )}
      </Label>

      <Input
        id={id}
        value={value}
        onChange={(e) => handleInputChange(e.target.value)}
        placeholder="e.g. naksh@kotak or 9876543210"
        className={cn(
          'h-11 rounded-[8px] border-[#E6E4DD] bg-[#FFFFFF] text-[#141413] focus-visible:border-[#141413] focus-visible:ring-[#141413]',
          inputClassName,
        )}
      />

      {parsed.status === 'needs_handle' && (
        <div
          data-testid="upi-extension-dropdown-wrap"
          className="flex flex-col gap-1.5 rounded-[8px] border border-[#E6E4DD] bg-[#FAF9F6] p-2.5"
        >
          <span className="text-[11px] font-semibold text-[#141413]/75">
            Pick bank or app extension for{' '}
            <span className="font-mono text-[#141413]">{parsed.prefix}</span>
          </span>
          <select
            aria-label="Bank or UPI app extension"
            data-testid="upi-extension-select"
            value=""
            onChange={(e) => {
              const handle = e.target.value
              if (!handle) return
              onChange(`${parsed.prefix}@${handle}`)
            }}
            className="min-h-[44px] w-full rounded-[8px] border border-[#E6E4DD] bg-[#FFFFFF] px-2.5 text-xs font-semibold text-[#141413] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#141413] md:min-h-[38px]"
          >
            <option value="">Select @bank / app extension…</option>
            <optgroup label="UPI Apps">
              {APP_HANDLES.map((entry) => (
                <option key={entry.handle} value={entry.handle}>
                  @{entry.handle} — {entry.label}
                </option>
              ))}
            </optgroup>
            <optgroup label="Major Banks">
              {BANK_HANDLES.map((entry) => (
                <option key={entry.handle} value={entry.handle}>
                  @{entry.handle} — {entry.label}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
      )}

      {submitError ? (
        <p
          role="alert"
          data-testid="upi-input-error"
          className="text-xs font-semibold text-[#C2412D]"
        >
          {submitError}
        </p>
      ) : parsed.status === 'valid' ? (
        <p
          data-testid="upi-input-provider-tag"
          className="text-xs font-semibold text-[#0F6E4A]"
        >
          {parsed.provider
            ? `${parsed.provider.label} · QR ready (${parsed.upiId})`
            : `Valid UPI ID · QR ready (${parsed.upiId})`}
        </p>
      ) : parsed.status === 'invalid' ? (
        <p className="text-xs font-semibold text-[#C2412D]">{parsed.reason}</p>
      ) : (
        <p className="text-xs text-[#141413]/60">
          Enter a full <span className="font-mono">name@bank</span> UPI ID or paste a{' '}
          <span className="font-mono">upi://</span> link.
        </p>
      )}
    </div>
  )
}
