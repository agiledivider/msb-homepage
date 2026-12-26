import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { EventArticle, type EventSeriesLink } from '@/components/Article'
import { EditButton } from '@/components/EditButton'
import { JsonLd } from '@/components/JsonLd'
import { loadReplacements } from '@/lib/cancelledEvents'
import { eventJsonLd, eventPageTitle } from '@/lib/eventSeo'
import { socialImageUrl } from '@/lib/mappers'
import { findBySlug, findForRequest } from '@/lib/publicData'
import { siteUrl } from '@/lib/seo'
import type { Event } from '@/payload-types'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const ev = await findBySlug('events', slug, 1)
  if (!ev) return {}
  const title = eventPageTitle(ev)
  const description = [ev.cancelled && ev.cancelReason, ev.description].filter(Boolean).join(' ') || undefined
  const image = socialImageUrl(ev.image)
  const url = `/events/${ev.slug}`
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'article',
      title,
      description,
      url,
      images: image ? [{ url: image }] : undefined,
    },
  }
}

export default async function EventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const ev = await findBySlug('events', slug, 2)
  if (!ev) notFound()
  const [series, replacements] = await Promise.all([liveSeries(ev), loadReplacements([ev])])
  const now = new Date()
  return (
    <>
      <JsonLd data={eventJsonLd(ev, now, siteUrl())} />
      <EventArticle ev={ev} series={series} replacement={replacements.get(ev.id)} now={now} />
      <EditButton target={{ collection: 'events', id: ev.id }} />
    </>
  )
}

/** The date's series (S5.32), only when its page is visible to this request: no link into a 404. Its text stands in for a date without one (S5.39). */
async function liveSeries(ev: Event): Promise<EventSeriesLink | undefined> {
  const id = typeof ev.series === 'object' ? ev.series?.id : ev.series
  if (id == null) return undefined
  const { docs } = await findForRequest({ collection: 'series', where: { id: { equals: id } }, limit: 1, depth: 1 })
  const s = docs[0]
  return s?.slug ? { title: s.title, slug: s.slug, body: s.body } : undefined
}
