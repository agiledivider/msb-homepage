'use client'

import { useEffect, useState } from 'react'
import { parseStatusResponse, type SpaceState, STATUS_ENDPOINT } from './spaceState'

const REFRESH_MS = 5 * 60 * 1000 // refresh every five minutes
const TIMEOUT_MS = 8000

/** Live state, refreshed every five minutes; null until the first answer (or if the API is down). */
export function useSpaceState(): SpaceState | null {
  const [state, setState] = useState<SpaceState | null>(null)

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const res = await fetch(STATUS_ENDPOINT, { signal: AbortSignal.timeout(TIMEOUT_MS) })
        if (!res.ok) return
        const next = parseStatusResponse(await res.json())
        if (active && next) setState(next)
      } catch {
        // Network error or timeout: keep the last known state (or the fallback).
      }
    }
    load()
    const id = setInterval(load, REFRESH_MS)
    return () => {
      active = false
      clearInterval(id)
    }
  }, [])

  return state
}
