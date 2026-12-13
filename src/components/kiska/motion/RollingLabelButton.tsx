import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { cn } from '@/lib/utils'

interface RollingLabelButtonProps {
  idleLabel: string
  copiedLabel?: string
  idleIcon?: ReactNode
  onAction: () => boolean | void | Promise<boolean | void>
  className?: string
  title?: string
  ariaLabel?: string
  'data-testid'?: string
}

/**
 * Tactile action button with a fixed-width vertical label roll transitioning
 * cleanly between idle state and transient check confirmation.
 */
export function RollingLabelButton({
  idleLabel,
  copiedLabel = 'Copied',
  idleIcon,
  onAction,
  className,
  title,
  ariaLabel,
  'data-testid': testId,
}: RollingLabelButtonProps) {
  const reducedMotion = usePrefersReducedMotion()
  const [confirmed, setConfirmed] = useState(false)
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  const handleClick = async () => {
    const result = await onAction()
    if (result === false) return
    setConfirmed(true)
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
    }
    timerRef.current = window.setTimeout(() => {
      setConfirmed(false)
    }, 1600)
  }

  return (
    <button
      type="button"
      title={title}
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={handleClick}
      className={cn(
        'inline-flex min-h-[44px] items-center justify-center rounded-[8px] px-3 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,transform] active:scale-[0.97] md:min-h-[36px]',
        className,
      )}
    >
      <span className="relative inline-grid overflow-hidden align-middle">
        <span
          aria-hidden={confirmed}
          className={cn(
            'col-start-1 row-start-1 inline-flex items-center justify-center gap-2',
            !reducedMotion &&
              'transition-[transform,opacity] duration-200 ease-out',
            confirmed
              ? '-translate-y-full opacity-0'
              : 'translate-y-0 opacity-100',
          )}
        >
          {idleIcon}
          <span>{idleLabel}</span>
        </span>

        <span
          aria-hidden={!confirmed}
          className={cn(
            'col-start-1 row-start-1 inline-flex items-center justify-center gap-2',
            !reducedMotion &&
              'transition-[transform,opacity] duration-200 ease-out',
            confirmed
              ? 'translate-y-0 opacity-100'
              : 'translate-y-full opacity-0',
          )}
        >
          <Check className="size-4 shrink-0" strokeWidth={1.75} />
          <span>{copiedLabel}</span>
        </span>
      </span>
    </button>
  )
}
