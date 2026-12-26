import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { EditButton } from '@/components/EditButton'
import { JsonLd } from '@/components/JsonLd'
import { WorkshopPage } from '@/components/WorkshopPage'
import { loadReplacements, upcomingDates } from '@/lib/cancelledEvents'
import { socialImageUrl } from '@/lib/mappers'
import { findBySlug, findForRequest } from '@/lib/publicData'
import { loadSpaceJsonLd } from '@/lib/spaceData'
import { CARD_SIZE } from '@/lib/workshopCard/size'
import { workshopDescription, workshopPageTitle } from '@/lib/workshopSeo'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const w = await findBySlug('workshops', slug, 1)
  if (!w) return {}
  const title = workshopPageTitle(w)
  const description = workshopDescription(w)
  const url = `/werkzeug/${w.slug}`
  const photo = socialImageUrl(w.cover)
  const image = photo ? { url: photo } : { url: `${url}/karte.png`, ...CARD_SIZE, alt: w.title }
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, images: [image] },
  }
}

export default async function WorkshopRoute({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const workshop = await findBySlug('workshops', slug, 1)
  if (!workshop) notFound()
  const mine = { workshops: { contains: workshop.id } }
  const [all, events, posts, space] = await Promise.all([
    findForRequest({ collection: 'workshops', sort: 'order', limit: 50, depth: 0 }),
    upcomingDates(mine, 3),
    findForRequest({ collection: 'blog', where: mine, sort: '-publishedAt', limit: 3, depth: 1 }),
    loadSpaceJsonLd(new Date()),
  ])
  return (
    <>
      <JsonLd data={space} />
      <WorkshopPage
        workshop={workshop}
        others={all.docs.filter((w) => w.id !== workshop.id)}
        events={events}
        posts={posts.docs}
        replacements={await loadReplacements(events)}
      />
      <EditButton target={{ collection: 'workshops', id: workshop.id }} />
    </>
  )
}
