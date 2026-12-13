import { useCallback, useState } from 'react'

const STORAGE_KEY = 'kiska_recent_rooms_v1'
const MAX_RECENT_ROOMS = 12

function readRecentCodes(): string[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    const cleaned: string[] = []
    for (const item of parsed) {
      if (typeof item !== 'string') continue
      const code = item.trim().toUpperCase()
      if (code.length === 6 && !cleaned.includes(code)) {
        cleaned.push(code)
      }
    }
    return cleaned.slice(0, MAX_RECENT_ROOMS)
  } catch {
    return []
  }
}

function persistRecentCodes(codes: string[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(codes))
  } catch {
    // Ignore localStorage failures
  }
}

export function recordRecentRoomCode(rawCode: string): void {
  const code = rawCode.trim().toUpperCase()
  if (code.length !== 6) return
  const next = [code, ...readRecentCodes().filter((c) => c !== code)].slice(
    0,
    MAX_RECENT_ROOMS,
  )
  persistRecentCodes(next)
}

export function useRecentRooms() {
  const [recentCodes, setRecentCodes] = useState<string[]>(() =>
    readRecentCodes(),
  )

  const addRecentRoom = useCallback((rawCode: string) => {
    const code = rawCode.trim().toUpperCase()
    if (code.length !== 6) return
    setRecentCodes((prev) => {
      const next = [code, ...prev.filter((c) => c !== code)].slice(
        0,
        MAX_RECENT_ROOMS,
      )
      persistRecentCodes(next)
      return next
    })
  }, [])

  const removeRecentRoom = useCallback((rawCode: string) => {
    const code = rawCode.trim().toUpperCase()
    setRecentCodes((prev) => {
      const next = prev.filter((c) => c !== code)
      persistRecentCodes(next)
      return next
    })
  }, [])

  const pruneMissingRooms = useCallback((validCodes: string[]) => {
    const validSet = new Set(validCodes.map((c) => c.trim().toUpperCase()))
    setRecentCodes((prev) => {
      const next = prev.filter((c) => validSet.has(c))
      if (next.length !== prev.length) {
        persistRecentCodes(next)
      }
      return next
    })
  }, [])

  const clearAllRooms = useCallback(() => {
    setRecentCodes([])
    persistRecentCodes([])
  }, [])

  return {
    recentCodes,
    addRecentRoom,
    removeRecentRoom,
    pruneMissingRooms,
    clearAllRooms,
  }
}
