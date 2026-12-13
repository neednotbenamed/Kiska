import { useLayoutEffect, useRef, type ReactNode } from 'react'
import gsap from 'gsap'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { cn } from '@/lib/utils'

export interface SegmentOption<T extends string> {
  value: T
  label: ReactNode
  testId?: string
}

interface SlidingSegmentedControlProps<T extends string> {
  options: ReadonlyArray<SegmentOption<T>>
  value: T
  onChange: (value: T) => void
  ariaLabel: string
  roleMode?: 'tablist' | 'group'
  indicatorTone?: 'white' | 'charcoal'
  fullWidth?: boolean
  className?: string
  buttonClassName?: string
}

/**
 * Editorial segmented control with measured GSAP pill indicator translation,
 * `ResizeObserver` stability, and reduced-motion instant positioning.
 */
export function SlidingSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  roleMode = 'tablist',
  indicatorTone = 'white',
  fullWidth = false,
  className,
  buttonClassName,
}: SlidingSegmentedControlProps<T>) {
  const reducedMotion = usePrefersReducedMotion()
  const containerRef = useRef<HTMLDivElement | null>(null)
  const indicatorRef = useRef<HTMLSpanElement | null>(null)
  const buttonRefs = useRef<Map<T, HTMLButtonElement>>(new Map())
  const mountedRef = useRef(false)

  useLayoutEffect(() => {
    const container = containerRef.current
    const indicator = indicatorRef.current
    const activeButton = buttonRefs.current.get(value)
    if (!container || !indicator || !activeButton) return

    const syncIndicator = (animate: boolean) => {
      const targetX = activeButton.offsetLeft
      const targetY = activeButton.offsetTop
      const targetW = activeButton.offsetWidth
      const targetH = activeButton.offsetHeight

      gsap.killTweensOf(indicator)

      if (!animate || reducedMotion) {
        gsap.set(indicator, {
          x: targetX,
          y: targetY,
          width: targetW,
          height: targetH,
          opacity: 1,
        })
      } else {
        gsap.to(indicator, {
          x: targetX,
          y: targetY,
          width: targetW,
          height: targetH,
          opacity: 1,
          duration: 0.22,
          ease: 'power3.out',
          overwrite: 'auto',
        })
      }
    }

    syncIndicator(mountedRef.current)
    mountedRef.current = true

    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => syncIndicator(false))
    observer.observe(container)
    observer.observe(activeButton)
    return () => observer.disconnect()
  }, [value, options.length, reducedMotion])

  return (
    <div
      ref={containerRef}
      role={roleMode}
      aria-label={ariaLabel}
      className={cn(
        'relative inline-flex items-center rounded-[8px] border border-[#E6E4DD] bg-[#F3F1EA] p-1',
        fullWidth && 'grid',
        className,
      )}
      style={
        fullWidth
          ? {
              gridTemplateColumns: `repeat(${String(options.length)}, minmax(0, 1fr))`,
            }
          : undefined
      }
    >
      <span
        ref={indicatorRef}
        aria-hidden="true"
        data-testid="sliding-segment-indicator"
        className={cn(
          'pointer-events-none absolute top-0 left-0 z-0 rounded-[6px] opacity-0 will-change-transform',
          indicatorTone === 'charcoal'
            ? 'bg-[#141413]'
            : 'border border-[#E6E4DD] bg-[#FFFFFF]',
        )}
      />

      {options.map((option) => {
        const active = value === option.value
        const isTab = roleMode === 'tablist'
        return (
          <button
            key={option.value}
            ref={(el) => {
              if (el) {
                buttonRefs.current.set(option.value, el)
              } else {
                buttonRefs.current.delete(option.value)
              }
            }}
            type="button"
            role={isTab ? 'tab' : undefined}
            aria-selected={isTab ? active : undefined}
            aria-pressed={isTab ? undefined : active}
            data-testid={option.testId}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative z-10 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] px-3 text-xs font-medium whitespace-nowrap transition-colors active:opacity-80 antialiased md:min-h-[36px] md:min-w-0',
              active
                ? indicatorTone === 'charcoal'
                  ? 'text-[#FFFFFF]'
                  : 'text-[#141413]'
                : 'text-ink-secondary hover:text-[#141413]',
              buttonClassName,
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
