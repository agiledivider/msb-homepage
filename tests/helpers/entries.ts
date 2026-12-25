/** Media and entries for tests, each with its own unique names. */
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { getPayloadClient } from '@/lib/getPayload'
import type { Media } from '@/payload-types'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'

export type Slug = 'blog' | 'events' | 'series' | 'pages' | 'workshops'

const skip = { context: { [EDITORIAL_SKIP]: true } }

/** Wide enough for Payload to write a file in some of the smaller sizes too. */
export const aMedium = async (): Promise<Media> => {
  const payload = await getPayloadClient()
  const data = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#888' } })
    .jpeg()
    .toBuffer()
  return payload.create({
    collection: 'media',
    data: { alt: 'Testbild' } as never,
    file: { data, mimetype: 'image/jpeg', name: `test-${randomUUID()}.jpg`, size: data.length },
  }) as Promise<Media>
}

/** Published and approved unless `draft`; answers with the id. */
export const anEntry = async (collection: Slug, data: object, { draft = false } = {}): Promise<number> => {
  const payload = await getPayloadClient()
  const title = `Test ${randomUUID().slice(0, 8)}`
  const { id } = await payload.create({
    collection,
    ...skip,
    draft,
    data: {
      title,
      name: title,
      slug: randomUUID(),
      ...(collection === 'events' ? { date: '2027-03-01T18:00:00.000Z' } : {}),
      ...(draft ? {} : { _status: 'published', reviewStatus: 'approved' }),
      ...data,
    } as never,
  })
  return id
}

export const aNewDraft = async (collection: Slug, id: number, data: object) =>
  (await getPayloadClient()).update({
    collection,
    id,
    draft: true,
    ...skip,
    data: { ...data, _status: 'draft' } as never,
  })
