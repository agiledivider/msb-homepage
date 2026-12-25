/**
 * S9.8: the CMS says where a medium is used (Tier B, real config on a temp
 * SQLite DB). Each test makes its own medium, so it only sees its own entries.
 */
import { randomUUID } from 'node:crypto'
import type { Block, Field, Payload } from 'payload'
import { createLocalReq } from 'payload'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { findMediaUsages, searchedCollections } from '@/lib/mediaUsage/find'
import { readableUsages } from '@/lib/mediaUsage/readable'
import { usesMedium } from '@/lib/mediaUsage/uses'
import type { Media } from '@/payload-types'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'
import { a, doc, p, t } from '@/seed/lexical'
import { aLogin, rest } from '../helpers/cmsRest'

let payload: Payload
let editorToken: string
let jpeg: Buffer

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  editorToken = (await aLogin(payload, `usage-${randomUUID()}`, [])).token
  jpeg = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#888' } })
    .jpeg()
    .toBuffer()
})

const aMedium = async () =>
  (await payload.create({
    collection: 'media',
    data: { alt: 'Testbild' } as never,
    file: { data: jpeg, mimetype: 'image/jpeg', name: `usage-${randomUUID()}.jpg`, size: jpeg.length },
  })) as Media

type Slug = 'blog' | 'events' | 'series' | 'pages' | 'workshops'
const skip = { context: { [EDITORIAL_SKIP]: true } }
const anEntry = async (collection: Slug, data: object, { draft = false } = {}) => {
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
const aNewDraft = (collection: Slug, id: number | string, data: object) =>
  payload.update({ collection, id, draft: true, ...skip, data: { ...data, _status: 'draft' } as never })

const found = async (media: Media) =>
  (await findMediaUsages(payload, media)).map((u) => `${u.slug}${u.id ? `:${u.id}` : ''} ${u.state}`).sort()

describe('every place in the schema that can hold a medium', () => {
  type Place = { path: string; data: Record<string, unknown> }
  const ID = 4711

  /** Independent of the code under test: one minimal entry for each media relation below `fields`. */
  const places = (fields: Field[], at: string): Place[] =>
    fields.flatMap((field): Place[] => {
      const named = 'name' in field && field.name ? field.name : undefined
      const path = named ? `${at}.${named}` : at
      const wrap = (inner: Place[], put: (data: Place['data']) => unknown = (d) => d): Place[] =>
        named ? inner.map((x) => ({ ...x, data: { [named]: put(x.data) } })) : inner
      const inBlocks = (blocks: Block[]) =>
        blocks.flatMap((b) =>
          places(b.fields, `${path}(${b.slug})`).map((x) => ({ ...x, data: { blockType: b.slug, ...x.data } })),
        )

      if (field.type === 'upload' || field.type === 'relationship') {
        const several = Array.isArray(field.relationTo)
        if (![field.relationTo].flat().includes('media')) return []
        const value = several ? { relationTo: 'media', value: ID } : ID
        return [{ path, data: { [named as string]: field.hasMany ? [value] : value } }]
      }
      if (field.type === 'tabs') {
        return field.tabs.flatMap((tab) => {
          const name = 'name' in tab ? tab.name : undefined
          const inner = places(tab.fields, name ? `${path}.${name}` : path)
          return name ? inner.map((x) => ({ ...x, data: { [name]: x.data } })) : inner
        })
      }
      if (field.type === 'blocks') return wrap(inBlocks(field.blocks), (d) => [d])
      if (field.type === 'array') return wrap(places(field.fields, path), (d) => [d])
      if (field.type === 'richText') {
        const { features } = (
          field.editor as unknown as {
            editorConfig: { features: { getSubFields: Map<string, (args: object) => Field[] | null> } }
          }
        ).editorConfig
        const node = (type: string, x: Place) => ({
          path: x.path,
          data: { [named as string]: { root: { type: 'root', children: [{ type, fields: x.data }] } } },
        })
        return [...features.getSubFields].flatMap(([type, get]) =>
          (get({}) ?? []).flatMap((sub) =>
            sub.type === 'blocks'
              ? inBlocks(sub.blocks).map((x) => node(type, x))
              : places([sub], `${path}<${type}>`).map((x) => node(type, x)),
          ),
        )
      }
      if ('fields' in field) return wrap(places(field.fields, path))
      return []
    })

  it('is searched, and the medium is recognised there', () => {
    const { collections, globals } = payload.config
    const searched = [...searchedCollections(payload.config), ...globals]
    // Payload's own: edit locks and folder contents, nothing a visitor or editor would call a use.
    const all = [...collections.filter((c) => !c.slug.startsWith('payload-')), ...globals]
    const checked = all.flatMap(({ slug, fields }) => places(fields, slug).map((place) => ({ slug, fields, ...place })))

    for (const { path, slug, fields, data } of checked) {
      expect(
        searched.map((s) => s.slug as string),
        path,
      ).toContain(slug)
      expect(usesMedium(fields, data, { id: ID, files: [] }), path).toBe(true)
      expect(usesMedium(fields, data, { id: 1, files: [] }), path).toBe(false)
    }
    expect(checked.map((c) => c.path)).toEqual(
      expect.arrayContaining([
        'blog.cover',
        'blog.body(polaroidCard).image',
        'blog.body<link>.doc',
        'events.image',
        'series.image',
        'workshops.cover',
        'heroSettings.image',
        'pages.layout(documents).items.document',
        'pages.layout(columns).left(prose).body<link>.doc',
      ]),
    )
  })
})

describe('findMediaUsages', () => {
  it('lists posts, events, series, Werkstätten, pages and settings', async () => {
    const media = await aMedium()
    const url = `/api/media/file/${media.filename}`
    const prose = (...children: Parameters<typeof p>) => ({ blockType: 'prose', body: doc([p(...children)]) })
    const upload = {
      type: 'upload',
      version: 3,
      format: '',
      id: 'u1',
      fields: null,
      relationTo: 'media',
      value: media.id,
    }
    const polaroid = {
      type: 'block',
      version: 2,
      format: '',
      fields: { id: 'b1', blockType: 'polaroidCard', image: media.id },
    }
    const internalLink = {
      ...a('Datei', ''),
      fields: { linkType: 'internal', newTab: false, doc: { relationTo: 'media', value: media.id } },
    }
    const entries: [Slug, object][] = [
      ['blog', { cover: media.id }],
      ['blog', { body: doc([upload]) }],
      ['blog', { body: doc([polaroid]) }],
      ['blog', { body: doc([p(internalLink)]) }],
      ['events', { image: media.id }],
      ['series', { image: media.id }],
      ['workshops', { cover: media.id }],
      [
        'pages',
        { layout: [{ blockType: 'documents', items: [{ title: 'Satzung', version: '2026', document: media.id }] }] },
      ],
      ['pages', { layout: [{ blockType: 'columns', split: '1-1', left: [], right: [prose(a('PDF', url))] }] }],
      ['pages', { layout: [prose(t(`Bild: ${media.sizes?.thumbnail?.url}`))] }],
    ]
    const expected = ['heroSettings live', 'siteSettings live']
    for (const [collection, data] of entries) expected.push(`${collection}:${await anEntry(collection, data)} live`)
    await anEntry('blog', { cover: (await aMedium()).id })
    await payload.updateGlobal({ slug: 'heroSettings', data: { image: media.id } as never })
    await payload.updateGlobal({
      slug: 'siteSettings',
      data: { footer: { links: [{ label: 'Satzung', url }] } } as never,
    })

    expect(await found(media)).toEqual(expected.sort())
  })

  it('names the entry the way the CMS does, with the date of an event', async () => {
    const media = await aMedium()
    const title = `Offene Tür ${randomUUID()}`
    const id = await anEntry('events', { title, image: media.id })
    expect(await findMediaUsages(payload, media)).toEqual([
      { slug: 'events', id, kind: 'Event', title, date: '2027-03-01T18:00:00.000Z', state: 'live' },
    ])
  })

  it('says nothing for an unused medium', async () => {
    expect(await found(await aMedium())).toEqual([])
  })

  it('tells drafts from what is online', async () => {
    const [media, other] = [await aMedium(), await aMedium()]
    const never = await anEntry('blog', { cover: media.id }, { draft: true })
    const added = await anEntry('blog', {})
    await aNewDraft('blog', added, { cover: media.id })
    const removed = await anEntry('pages', {
      layout: [{ blockType: 'documents', items: [{ title: 'Plan', version: '2026', document: media.id }] }],
    })
    await aNewDraft('pages', removed, { layout: [] })
    const kept = await anEntry('events', { image: media.id })
    await aNewDraft('events', kept, { description: 'neu' })
    const swappedBeforePublishing = await anEntry('blog', { cover: media.id }, { draft: true })
    await aNewDraft('blog', swappedBeforePublishing, { cover: other.id })

    expect(await found(media)).toEqual(
      [`blog:${never} offline`, `blog:${added} draftOnly`, `pages:${removed} liveOnly`, `events:${kept} live`].sort(),
    )
    expect(await found(other)).toEqual([`blog:${swappedBeforePublishing} offline`])
  })

  it('follows a change at once and ignores older versions', async () => {
    const media = await aMedium()
    const id = await anEntry('blog', { cover: media.id })
    expect(await found(media)).toEqual([`blog:${id} live`])
    await payload.update({
      collection: 'blog',
      id,
      ...skip,
      data: { cover: null, _status: 'published', reviewStatus: 'approved' } as never,
    })
    expect(await found(media)).toEqual([])
  })
})

describe('who gets to see it', () => {
  it('answers a signed-in editor, drafts included', async () => {
    const media = await aMedium()
    const id = await anEntry('blog', { cover: media.id }, { draft: true })
    const { status, body } = await rest(editorToken, 'GET', `/media/${media.id}/usages`)
    expect(status).toBe(200)
    expect(body).toMatchObject({ usages: [{ slug: 'blog', id, kind: 'Blogbeitrag', state: 'offline' }], hidden: 0 })
  })

  it('answers 404 for a medium that does not exist', async () => {
    expect((await rest(editorToken, 'GET', '/media/99999999/usages')).status).toBe(404)
  })

  it('tells anonymous visitors nothing, neither here nor in the public answer for the medium', async () => {
    const media = await aMedium()
    const title = `Geheim ${randomUUID()}`
    await anEntry('blog', { title, cover: media.id }, { draft: true })

    const usages = await rest('', 'GET', `/media/${media.id}/usages`)
    expect(usages.status).toBe(401)
    const medium = await rest('', 'GET', `/media/${media.id}?depth=2`)
    expect(medium.status).toBe(200)
    expect(medium.body).not.toHaveProperty('usage')
    expect(JSON.stringify([usages.body, medium.body])).not.toContain(title)
  })

  it('leaves out what a user may not read', async () => {
    const media = await aMedium()
    const live = await anEntry('blog', { cover: media.id })
    await anEntry('blog', { cover: media.id }, { draft: true })
    const all = await findMediaUsages(payload, media)
    expect(all).toHaveLength(2)
    // Nobody signed in is the only reader today who may see less than everything.
    const anonymous = await createLocalReq({}, payload)
    expect((await readableUsages(anonymous, all)).map((u) => u.id)).toEqual([live])
  })
})
