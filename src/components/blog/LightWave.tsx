'use client'

import { type ReactNode, useEffect, useRef, useState } from 'react'

/**
 * Sets `data-lit` once its content reaches the middle of the screen, which
 * starts the light chain's one wave (`group-data-lit/lights:` in LightChain).
 */
export function LightWave({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [lit, setLit] = useState(false)

  useEffect(() => {
    if (!ref.current) return
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return
        setLit(true)
        seen.disconnect()
      },
      { rootMargin: '-35% 0px' },
    )
    seen.observe(ref.current)
    return () => seen.disconnect()
  }, [])

  return (
    <div ref={ref} data-lit={lit || undefined} className="group/lights">
      {children}
    </div>
  )
}
