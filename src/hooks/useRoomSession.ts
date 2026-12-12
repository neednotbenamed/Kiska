import { useCallback, useState } from 'react'

function sessionStorageKey(code: string): string {
  return `kiska_session_${code.trim().toUpperCase()}`
}

function readStoredToken(code: string): string | undefined {
  if (typeof window === 'undefined' || !code.trim()) return undefined
  try {
    const val = window.sessionStorage.getItem(sessionStorageKey(code))
    return val && val.trim().length > 0 ? val : undefined
  } catch {
    return undefined
  }
}

export function useRoomSession(code: string) {
  const normalizedCode = code.trim().toUpperCase()
  const [state, setState] = useState<{
    code: string
    token: string | undefined
  }>(() => ({
    code: normalizedCode,
    token: readStoredToken(normalizedCode),
  }))

  const sessionToken =
    state.code === normalizedCode
      ? state.token
      : readStoredToken(normalizedCode)

  const setSessionToken = useCallback(
    (token: string) => {
      if (!normalizedCode) return
      try {
        window.sessionStorage.setItem(sessionStorageKey(normalizedCode), token)
      } catch {
        // Ignore storage quota errors in restricted browsing modes
      }
      setState({ code: normalizedCode, token })
    },
    [normalizedCode],
  )

  const clearSessionToken = useCallback(() => {
    if (!normalizedCode) return
    try {
      window.sessionStorage.removeItem(sessionStorageKey(normalizedCode))
    } catch {
      // Ignore storage errors
    }
    setState({ code: normalizedCode, token: undefined })
  }, [normalizedCode])

  return {
    sessionToken,
    setSessionToken,
    clearSessionToken,
  }
}

export function saveRoomSessionToken(code: string, token: string): void {
  const normalized = code.trim().toUpperCase()
  if (!normalized || typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(sessionStorageKey(normalized), token)
  } catch {
    // Ignore storage errors
  }
}
