import { useSyncExternalStore } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

/** Synchronously checks user/OS reduced-motion preference when available. */
export function getPrefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false
  }
  return window.matchMedia(QUERY).matches
}

function subscribeReducedMotion(callback: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }
  const media = window.matchMedia(QUERY)
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', callback)
    return () => media.removeEventListener('change', callback)
  }
  media.addListener(callback)
  return () => media.removeListener(callback)
}

/** Reactive hook subscribing to `(prefers-reduced-motion: reduce)` changes. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    getPrefersReducedMotion,
    () => false,
  )
}
