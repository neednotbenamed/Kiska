import { useRef } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { formatPaiseParts } from '../../../../shared/math'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import { cn } from '@/lib/utils'

interface RollingCurrencyProps {
  paise: number
  showSign?: boolean
  variant?: 'hero' | 'card' | 'inline'
  className?: string
  wholeClassName?: string
  fractionClassName?: string
  'data-testid'?: string
}

/**
 * Tabular INR currency display splitting whole rupees and fractional paise,
 * animating changed digits vertically via GSAP while honoring reduced motion.
 */
export function RollingCurrency({
  paise,
  showSign = false,
  variant = 'inline',
  className,
  wholeClassName,
  fractionClassName,
  'data-testid': testId,
}: RollingCurrencyProps) {
  const reducedMotion = usePrefersReducedMotion()
  const rootRef = useRef<HTMLSpanElement | null>(null)
  const prevPaiseRef = useRef<number | null>(null)
  const prevFullTextRef = useRef<string | null>(null)

  const parts = formatPaiseParts(paise, { showSign })
  const wholeChars = Array.from(parts.wholeWithSign)
  const fractionChars = Array.from(parts.fractionPart)

  useGSAP(
    () => {
      const root = rootRef.current
      if (!root) return

      const prevPaise = prevPaiseRef.current
      const prevText = prevFullTextRef.current
      prevPaiseRef.current = paise
      prevFullTextRef.current = parts.fullText

      if (prevPaise === null || prevPaise === paise || reducedMotion) {
        return
      }

      const direction = paise > prevPaise ? 1 : -1
      const allNodes = Array.from(
        root.querySelectorAll<HTMLElement>('[data-roll-char]'),
      )
      const currentChars = Array.from(parts.fullText)
      const previousChars = prevText ? Array.from(prevText) : []

      const firstDiff = currentChars.findIndex(
        (ch, idx) => ch !== previousChars[idx],
      )
      const startIndex = firstDiff === -1 ? 0 : firstDiff
      const targetNodes = allNodes.slice(startIndex)
      if (targetNodes.length === 0) return

      gsap.killTweensOf(allNodes)
      gsap.fromTo(
        targetNodes,
        { yPercent: direction * 60, opacity: 0.35 },
        {
          yPercent: 0,
          opacity: 1,
          duration: 0.36,
          stagger: 0.024,
          ease: 'power3.out',
          overwrite: 'auto',
          clearProps: 'transform,opacity',
        },
      )
    },
    { scope: rootRef, dependencies: [paise, parts.fullText, reducedMotion] },
  )

  return (
    <span
      ref={rootRef}
      data-testid={testId}
      aria-label={parts.fullText}
      className={cn('inline-flex items-baseline tabular-nums', className)}
    >
      <span className={cn('inline-flex items-baseline', wholeClassName)}>
        {wholeChars.map((ch, idx) => (
          <span
            key={`w-${String(idx)}`}
            aria-hidden="true"
            className="inline-block overflow-hidden align-baseline"
          >
            <span data-roll-char className="inline-block">
              {ch}
            </span>
          </span>
        ))}
      </span>
      <span
        className={cn(
          'inline-flex items-baseline',
          variant === 'hero'
            ? 'text-[0.5em] font-normal tracking-normal text-ink-muted'
            : 'text-[0.82em] opacity-85',
          fractionClassName,
        )}
      >
        {fractionChars.map((ch, idx) => (
          <span
            key={`f-${String(idx)}`}
            aria-hidden="true"
            className="inline-block overflow-hidden align-baseline"
          >
            <span data-roll-char className="inline-block">
              {ch}
            </span>
          </span>
        ))}
      </span>
    </span>
  )
}
