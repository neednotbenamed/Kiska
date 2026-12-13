import { useSyncExternalStore } from 'react'

const MOBILE_QUERY = '(max-width: 767px)'

function subscribeViewport(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  const mq = window.matchMedia(MOBILE_QUERY)
  mq.addEventListener('change', callback)
  return () => mq.removeEventListener('change', callback)
}

function getViewportSnapshot(): boolean {
  if (typeof window === 'undefined') return false
  return window.matchMedia(MOBILE_QUERY).matches
}

/** Returns true when the viewport width is below the 768px desktop breakpoint. */
export function useIsMobileViewport(): boolean {
  return useSyncExternalStore(
    subscribeViewport,
    getViewportSnapshot,
    () => false,
  )
}
