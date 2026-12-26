'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { BTN_SECONDARY, BTN_SHAPE } from '@/components/ui'
import { startPageList } from '@/lib/nextPerSeries'
import type { StartPageEvent } from '@/lib/startPageEvents'
import { ListView } from './ListView'
import { hydrateEvent } from './model'

const MINUTE = 60_000

/**
 * The homepage "Was läuft" feed.
 *
 * Renders the next `limit` upcoming events, a series only with its next date
 * and one place kept for a one-off event (S5.40). It works this out again with
 * the browser's clock after hydration and while the page stays open: a
 * statically published bundle or a forgotten tab would otherwise keep
 * advertising events that have already happened. The server passes more than is
 * displayed so there's something left to show as the front of the list expires.
 * Below the list a button leads on to all events (S5.37).
 */
export function UpcomingList({ events, nowIso, limit }: { events: StartPageEvent[]; nowIso: string; limit: number }) {
  const [now, setNow] = useState(() => new Date(nowIso))
  useEffect(() => {
    const tick = () => setNow(new Date())
    tick()
    const timer = setInterval(tick, MINUTE)
    return () => clearInterval(timer)
  }, [])

  const shown = useMemo(
    () =>
      startPageList(
        events.map((e) => ({ ...e, ...hydrateEvent(e) })),
        now,
        limit,
      ),
    [events, now, limit],
  )

  return (
    <>
      <ListView events={shown} />
      <Link href="/events" className={`mt-5 max-md:w-full ${BTN_SHAPE} ${BTN_SECONDARY}`}>
        Alle Events ansehen →
      </Link>
    </>
  )
}
