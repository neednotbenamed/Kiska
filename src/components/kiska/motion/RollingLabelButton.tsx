import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import gsap from 'gsap'
import { Check } from 'lucide-react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { cn } from '@/lib/utils'

interface RollingLabelButtonProps {
  idleLabel: string
  copiedLabel?: string
  idleIcon?: ReactNode
  onAction: () => boolean | void | Promise<boolean | void>
  className?: string
  confirmedClassName?: string
  title?: string
  ariaLabel?: string
  'data-testid'?: string
}

/**
 * Tactile action button with a fixed-width vertical GSAP label roll,
 * crisp 0.18s confirmation transition, and 1000ms hold window.
 */
export function RollingLabelButton({
  idleLabel,
  copiedLabel = 'Copied',
  idleIcon,
  onAction,
  className,
  confirmedClassName = 'border-[#0F6E4A]/35 bg-[#ECF7F2] text-[#0F6E4A] hover:bg-[#ECF7F2]',
  title,
  ariaLabel,
  'data-testid': testId,
}: RollingLabelButtonProps) {
  const reducedMotion = usePrefersReducedMotion()
  const [confirmed, setConfirmed] = useState(false)
  const idleRef = useRef<HTMLSpanElement | null>(null)
  const copiedRef = useRef<HTMLSpanElement | null>(null)
  const timerRef = useRef<number | null>(null)
  const hasMountedRef = useRef(false)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current)
      }
    }
  }, [])

  useLayoutEffect(() => {
    const idleEl = idleRef.current
    const copiedEl = copiedRef.current
    if (!idleEl || !copiedEl) return

    gsap.killTweensOf([idleEl, copiedEl])

    if (!hasMountedRef.current || reducedMotion) {
      hasMountedRef.current = true
      gsap.set(idleEl, {
        yPercent: confirmed ? -110 : 0,
        opacity: confirmed ? 0 : 1,
      })
      gsap.set(copiedEl, {
        yPercent: confirmed ? 0 : 110,
        opacity: confirmed ? 1 : 0,
      })
      return
    }

    if (confirmed) {
      gsap.to(idleEl, {
        yPercent: -110,
        opacity: 0,
        duration: 0.18,
        ease: 'power3.out',
        overwrite: 'auto',
      })
      gsap.fromTo(
        copiedEl,
        { yPercent: 110, opacity: 0 },
        {
          yPercent: 0,
          opacity: 1,
          duration: 0.18,
          ease: 'power3.out',
          overwrite: 'auto',
        },
      )
    } else {
      gsap.fromTo(
        idleEl,
        { yPercent: -110, opacity: 0 },
        {
          yPercent: 0,
          opacity: 1,
          duration: 0.18,
          ease: 'power3.out',
          overwrite: 'auto',
        },
      )
      gsap.to(copiedEl, {
        yPercent: 110,
        opacity: 0,
        duration: 0.18,
        ease: 'power3.out',
        overwrite: 'auto',
      })
    }
  }, [confirmed, reducedMotion])

  const handleClick = async () => {
    const result = await onAction()
    if (result === false) return
    setConfirmed(true)
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current)
    }
    timerRef.current = window.setTimeout(() => {
      setConfirmed(false)
    }, 1000)
  }

  return (
    <button
      type="button"
      title={title}
      aria-label={ariaLabel}
      data-testid={testId}
      onClick={handleClick}
      className={cn(
        'inline-flex min-h-[44px] items-center justify-center rounded-[8px] px-3 text-xs font-medium whitespace-nowrap transition-[color,background-color,border-color,transform] active:scale-[0.98] antialiased md:min-h-[36px]',
        className,
        confirmed && confirmedClassName,
      )}
    >
      <span className="relative inline-grid overflow-hidden align-middle">
        <span
          ref={idleRef}
          aria-hidden={confirmed}
          className="col-start-1 row-start-1 inline-flex items-center justify-center gap-2 will-change-transform"
        >
          {idleIcon}
          <span>{idleLabel}</span>
        </span>

        <span
          ref={copiedRef}
          aria-hidden={!confirmed}
          className="col-start-1 row-start-1 inline-flex items-center justify-center gap-2 will-change-transform"
        >
          <Check className="size-4 shrink-0" strokeWidth={1.75} />
          <span>{copiedLabel}</span>
        </span>
      </span>
    </button>
  )
}
