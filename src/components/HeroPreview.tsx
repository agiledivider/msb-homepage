import { type Face, HeroComponent } from '@/blocks/Hero/Component'
import { TAKES_PLACE } from '@/lib/cancellation'
import { getPayloadClient } from '@/lib/getPayload'
import { blogToFace, eventToFace, fallbackBlogFace, fallbackEventFace, heroToFace } from '@/lib/mappers'
import { PHONES } from '@/lib/phoneSizes'
import { findPublic } from '@/lib/publicData'
import type { Blog, Event } from '@/payload-types'

type Props = {
  /** The doc being edited/previewed; it takes its slot in the carousel. */
  edited:
    | { collection: 'blog'; doc: Blog | undefined }
    | { collection: 'events'; doc: Event | undefined }
    | { collection: 'hero' } // the hero settings' own face; the others are what's live
  /** Read the hero global's draft (only under a verified CMS session). */
  draftGlobal: boolean
  /** Rendered inside the mobile iframe: just the hero. */
  bare: boolean
  /** Same page with bare=1, for the phone iframes. */
  mobileSrc: string
}

const FRAME = 8 // px border around each phone

async function latestPostFace(): Promise<Face> {
  const { docs } = await findPublic({ collection: 'blog', sort: '-publishedAt', limit: 1, depth: 2 })
  return docs[0] ? blogToFace(docs[0]) : fallbackBlogFace
}

async function nextEventFace(): Promise<Face> {
  const { docs } = await findPublic({
    collection: 'events',
    where: { and: [TAKES_PLACE, { date: { greater_than_equal: new Date().toISOString() } }] },
    sort: 'date',
    limit: 1,
    depth: 2,
  })
  return docs[0] ? eventToFace(docs[0]) : fallbackEventFace
}

/**
 * How a blog post / event looks in the homepage hero carousel: the real 3-face
 * hero with the previewed doc in its slot, desktop plus a frame per common phone size.
 * The other faces are what's live.
 */
export async function HeroPreview({ edited, draftGlobal, bare, mobileSrc }: Props) {
  const payload = await getPayloadClient()
  const hero = await payload.findGlobal({ slug: 'heroSettings', depth: 2, draft: draftGlobal })

  // A cancelled event leaves the carousel (S5.34): the preview shows who takes its place.
  const cancelled = edited.collection === 'events' && edited.doc?.cancelled === true
  let blogFace: Face
  let eventFace: Face
  let initialFace: number

  if (edited.collection === 'blog') {
    blogFace = edited.doc ? blogToFace(edited.doc) : fallbackBlogFace
    eventFace = await nextEventFace()
    initialFace = 1
  } else if (edited.collection === 'hero') {
    ;[blogFace, eventFace] = await Promise.all([latestPostFace(), nextEventFace()])
    initialFace = 0
  } else {
    eventFace = cancelled ? await nextEventFace() : edited.doc ? eventToFace(edited.doc) : fallbackEventFace
    blogFace = await latestPostFace()
    initialFace = 2
  }

  const faces: Face[] = [heroToFace(hero), blogFace, eventFace]

  // Each iframe's own viewport makes the CSS md: breakpoints + isMobile resolve to the real mobile layout.
  // Same padding as the homepage (px-4, nothing on top), so the frames show the real margins.
  if (bare) {
    return (
      <main className="px-4 pb-5">
        <HeroComponent faces={faces} initialFace={initialFace} autoPlay={false} />
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-shell px-4 pb-16 pt-6 md:px-8">
      {cancelled ? (
        <p className="m-0 mb-4 text-[15px]">
          Abgesagte Events stehen nicht im Karussell. Hier siehst du, was stattdessen erscheint.
        </p>
      ) : null}
      <div className="mb-2 font-mono text-[14px] tracking-[.08em] text-muted">DESKTOP</div>
      <HeroComponent faces={faces} initialFace={initialFace} autoPlay={false} />

      <div className="mb-3 mt-12 font-mono text-[14px] tracking-[.08em] text-muted">
        MOBIL · {PHONES.length} GRÖSSEN
      </div>
      <div className="-mx-4 flex gap-6 overflow-x-auto px-4 pb-6 md:-mx-8 md:px-8">
        {PHONES.map((p) => (
          <figure key={p.name} className="m-0 shrink-0">
            <figcaption className="mb-2 font-mono text-[14px] text-muted">
              {p.name} · {p.w}×{p.h}
            </figcaption>
            <iframe
              src={mobileSrc}
              title={`Hero-Vorschau ${p.name}`}
              loading="lazy"
              className="block rounded-[26px] border-ink/85 bg-paper shadow-[0_30px_70px_-30px_rgba(0,0,0,.5)]"
              style={{ width: p.w + 2 * FRAME, height: p.h + 2 * FRAME, borderWidth: FRAME, borderStyle: 'solid' }}
            />
          </figure>
        ))}
      </div>
    </main>
  )
}
