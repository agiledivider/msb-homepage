import { findPublic } from '@/lib/publicData'
import { workshopCard } from '@/lib/workshopCard/card'

export const dynamic = 'force-dynamic'

/** Preview picture for shared links to a workshop without a photo (S10.5). Never for a draft: caches keep it. */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const { docs } = await findPublic({
    collection: 'workshops',
    where: { slug: { equals: slug } },
    limit: 1,
    depth: 0,
    select: { title: true, icon: true },
  })
  const workshop = docs[0]
  return workshop ? workshopCard(workshop) : new Response('Not found', { status: 404 })
}
