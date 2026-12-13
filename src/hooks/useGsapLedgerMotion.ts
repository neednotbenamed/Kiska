import { useRef, type RefObject } from 'react'
import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'

gsap.registerPlugin(useGSAP)

/**
 * Staggers friend balance cards onto the canvas once per visited room code so
 * live Convex data updates do not re-trigger entrance motion.
 */
export function useFriendCardsEntrance(
  containerRef: RefObject<HTMLElement | null>,
  roomKey: string,
) {
  const reducedMotion = usePrefersReducedMotion()
  const enteredRoomRef = useRef<string | null>(null)

  useGSAP(
    () => {
      const container = containerRef.current
      if (!container) return

      if (enteredRoomRef.current === roomKey) return
      enteredRoomRef.current = roomKey

      if (reducedMotion) return

      const cards = Array.from(
        container.querySelectorAll<HTMLElement>('[data-friend-card]'),
      )
      if (cards.length === 0) return

      gsap.fromTo(
        cards,
        { y: 10, opacity: 0 },
        {
          y: 0,
          opacity: 1,
          duration: 0.32,
          stagger: 0.045,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        },
      )
    },
    { scope: containerRef, dependencies: [roomKey, reducedMotion] },
  )
}

/**
 * Animates collapsible receipt breakdown panels with smooth height/opacity
 * unfold and immediate cleanup when reduced motion is active.
 */
export function useExpandReveal(
  elementRef: RefObject<HTMLElement | null>,
  triggerKey: string | number,
  enabled = true,
) {
  const reducedMotion = usePrefersReducedMotion()

  useGSAP(
    () => {
      const el = elementRef.current
      if (!el || !enabled || reducedMotion) return

      gsap.fromTo(
        el,
        { height: 0, opacity: 0 },
        {
          height: 'auto',
          opacity: 1,
          duration: 0.26,
          ease: 'power3.out',
          clearProps: 'height,opacity',
        },
      )
    },
    { scope: elementRef, dependencies: [triggerKey, enabled, reducedMotion] },
  )
}

/**
 * Calm reveal animation when a trip transitions to the All Settled state.
 */
export function useSettledReveal(
  containerRef: RefObject<HTMLElement | null>,
  isSettled: boolean,
) {
  const reducedMotion = usePrefersReducedMotion()
  const wasSettledRef = useRef(false)

  useGSAP(
    () => {
      const el = containerRef.current
      if (!el || !isSettled || reducedMotion) {
        wasSettledRef.current = isSettled
        return
      }
      const badge = el.querySelector<HTMLElement>('[data-settled-badge]')
      if (!badge) return

      gsap.fromTo(
        badge,
        { scale: 0.88, opacity: 0 },
        {
          scale: 1,
          opacity: 1,
          duration: 0.36,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        },
      )
      wasSettledRef.current = true
    },
    { scope: containerRef, dependencies: [isSettled, reducedMotion] },
  )
}
