import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { seriesPath } from '@/collections/Series'
import { EditButton } from '@/components/EditButton'
import { SeriesPage } from '@/components/SeriesPage'
import { loadReplacements, upcomingDates } from '@/lib/cancelledEvents'
import { startOfTodayBerlin } from '@/lib/eventTime'
import { socialImageUrl } from '@/lib/mappers'
import { findBySlug, findForRequest } from '@/lib/publicData'

export const dynamic = 'force-dynamic'

/** Past dates shown on a series page; the oldest series (Handarbeitstreff) has about 25. */
const PAST_LIMIT = 100

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const s = await findBySlug('series', slug, 1)
  if (!s) return {}
  const title = `${s.title} · MakerSpace Bonn`
  const description = s.description || s.rhythm || undefined
  const image = socialImageUrl(s.image)
  const url = seriesPath(s.slug)
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, images: image ? [{ url: image }] : undefined },
  }
}

export default async function SeriesRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const series = await findBySlug('series', slug, 1)
  if (!series) notFound()
  const mine = { series: { equals: series.id } }
  const today = startOfTodayBerlin().toISOString()
  const workshopIds = (series.workshops ?? []).map((w) => (typeof w === 'object' ? w.id : w))
  const [upcoming, past, workshops] = await Promise.all([
    upcomingDates(mine, 6),
    findForRequest({
      collection: 'events',
      where: { and: [mine, { date: { less_than: today } }] },
      sort: '-date',
      limit: PAST_LIMIT,
      depth: 0,
    }),
    workshopIds.length
      ? findForRequest({ collection: 'workshops', where: { id: { in: workshopIds } }, sort: 'order', depth: 0 })
      : Promise.resolve({ docs: [] }),
  ])
  return (
    <>
      <SeriesPage
        series={series}
        upcoming={upcoming}
        past={past.docs}
        workshops={workshops.docs}
        replacements={await loadReplacements(upcoming)}
      />
      <EditButton target={{ collection: 'series', id: series.id }} />
    </>
  )
}
