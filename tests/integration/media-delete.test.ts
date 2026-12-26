/**
 * S9.9: a medium that is still used can't be deleted (Tier B, real config on a
 * temp SQLite DB and media folder). Each test makes its own media and entries.
 */
import { randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import path from 'node:path'
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { getPayloadClient } from '@/lib/getPayload'
import type { Media } from '@/payload-types'
import { a, doc, p } from '@/seed/lexical'
import { aLogin, rest } from '../helpers/cmsRest'
import { elementAt } from '../helpers/elementAt'
import { aMedium, aNewDraft, anEntry } from '../helpers/entries'

let payload: Payload
let editor: string

beforeAll(async () => {
  payload = await getPayloadClient()
  editor = (await aLogin(payload, `delete-${randomUUID()}`, [])).token
})

const filesOf = (media: Media) =>
  [media.filename, ...Object.values(media.sizes ?? {}).map((size) => size?.filename)]
    .filter((name) => typeof name === 'string')
    .map((name) => path.join(process.env.MEDIA_DIR as string, name))

const rowExists = async ({ id }: Media) =>
  (await payload.count({ collection: 'media', where: { id: { equals: id } } })).totalDocs === 1

const expectUntouched = async (media: Media) => {
  expect(await rowExists(media)).toBe(true)
  expect(filesOf(media).length).toBeGreaterThan(1)
  expect(filesOf(media).filter((file) => !existsSync(file))).toEqual([])
}
const expectGone = async (media: Media) => {
  expect(await rowExists(media)).toBe(false)
  expect(filesOf(media).length).toBeGreaterThan(1)
  expect(filesOf(media).filter((file) => existsSync(file))).toEqual([])
}

const deleteOne = (media: Media) => rest(editor, 'DELETE', `/media/${media.id}`)
const deleteMany = (...media: Media[]) =>
  rest(editor, 'DELETE', `/media?limit=0&${media.map((m, i) => `where[id][in][${i}]=${m.id}`).join('&')}`)
const messages = ({ body }: Awaited<ReturnType<typeof rest>>) => body.errors?.map((e) => e.message)
const refusal = (media: Media, places: string) =>
  `„${media.filename}“ wurde nicht gelöscht, weil es noch verwendet wird: ${places}.`

describe('a medium that is still used', () => {
  const cases: [string, (media: Media, title: string) => Promise<unknown>, (title: string) => string][] = [
    ['online', (m, title) => anEntry('blog', { title, cover: m.id }), (title) => `Blogbeitrag „${title}“`],
    [
      'in an event, named with its date',
      (m, title) => anEntry('events', { title, image: m.id }),
      (title) => `Event „${title}“ (01.03.2027)`,
    ],
    [
      'only in an entry that is a draft',
      (m, title) => anEntry('events', { title, image: m.id }, { draft: true }),
      (title) => `Event „${title}“ (01.03.2027 · Entwurf)`,
    ],
    [
      'only in the new draft of an entry',
      async (m, title) => aNewDraft('blog', await anEntry('blog', { title }), { cover: m.id }),
      (title) => `Blogbeitrag „${title}“ (Nur im neuen Entwurf)`,
    ],
    [
      'only in the version visitors see',
      async (m, title) => aNewDraft('blog', await anEntry('blog', { title, cover: m.id }), { cover: null }),
      (title) => `Blogbeitrag „${title}“ (Noch online, im neuen Entwurf entfernt)`,
    ],
    [
      'as a link in a text',
      (m, title) => anEntry('blog', { title, body: doc([p(a('PDF', `/api/media/file/${m.filename}`))]) }),
      (title) => `Blogbeitrag „${title}“`,
    ],
  ]

  it.each(cases)('stays when used %s', async (_, use, place) => {
    const media = await aMedium()
    const title = `Titel ${randomUUID()}`
    await use(media, title)

    const answer = await deleteOne(media)

    expect(answer.status).toBe(409)
    expect(messages(answer)).toEqual([refusal(media, place(title))])
    await expectUntouched(media)
  })

  it('stays when used in a setting', async () => {
    const media = await aMedium()
    await payload.updateGlobal({ slug: 'heroSettings', data: { image: media.id } as never })
    const { label } = payload.config.globals.find((g) => g.slug === 'heroSettings') ?? {}

    expect(messages(await deleteOne(media))).toEqual([refusal(media, `Einstellung „${label}“`)])
    await expectUntouched(media)
  })

  it('stays when code deletes it through the Local API', async () => {
    const media = await aMedium()
    await anEntry('blog', { cover: media.id })

    await expect(payload.delete({ collection: 'media', id: media.id })).rejects.toThrow('noch verwendet')
    await expectUntouched(media)
  })

  it('names five places and counts the rest', async () => {
    const media = await aMedium()
    for (let i = 0; i < 7; i++) await anEntry('events', { image: media.id })

    const [message] = messages(await deleteOne(media)) ?? []

    expect(message?.match(/Event „/g)).toHaveLength(5)
    expect(message).toMatch(/ und 2 weitere\. Alle Stellen stehen beim Medium unter „Verwendet in“\.$/)
  })

  it('counts entries the user may not read, without their titles', async () => {
    const media = await aMedium()
    const title = `Geheim ${randomUUID()}`
    await anEntry('blog', { title, cover: media.id }, { draft: true })

    // Every CMS account may read all entries today, so this is code without a user.
    const refused = await payload.delete({ collection: 'media', id: media.id }).catch((error: Error) => error)

    expect((refused as Error).message).toBe(refusal(media, 'ein Eintrag, den du nicht sehen darfst'))
  })

  it('can be deleted once nothing uses it any more', async () => {
    const media = await aMedium()
    const id = await anEntry('blog', { cover: media.id }, { draft: true })
    expect((await deleteOne(media)).status).toBe(409)

    await payload.delete({ collection: 'blog', id })

    expect((await deleteOne(media)).status).toBe(200)
    await expectGone(media)
  })
})

describe('an unused medium', () => {
  it('is deleted with all its files', async () => {
    const media = await aMedium()
    expect((await deleteOne(media)).status).toBe(200)
    await expectGone(media)
  })

  it('still needs a login', async () => {
    const media = await aMedium()
    expect((await rest('', 'DELETE', `/media/${media.id}`)).status).toBe(403)
    await expectUntouched(media)
  })
})

describe('deleting several media at once', () => {
  it('deletes the unused ones and says for each other one where it is used', async () => {
    const [unused, used, inDraft, alsoUnused] = [await aMedium(), await aMedium(), await aMedium(), await aMedium()]
    const title = `Titel ${randomUUID()}`
    await anEntry('blog', { title, cover: used.id })
    await anEntry('blog', { title, cover: inDraft.id }, { draft: true })

    const answer = await deleteMany(unused, used, inDraft, alsoUnused)

    expect(answer.body.docs?.map((d) => d.id).sort()).toEqual([unused.id, alsoUnused.id].sort())
    expect(answer.body.message).toBe('2 von 4 Medien konnten nicht gelöscht werden.')
    expect(messages(answer)?.sort()).toEqual(
      [refusal(used, `Blogbeitrag „${title}“`), refusal(inDraft, `Blogbeitrag „${title}“ (Entwurf)`)].sort(),
    )
    await Promise.all([expectGone(unused), expectGone(alsoUnused), expectUntouched(used), expectUntouched(inDraft)])
  })

  it('reads the entries once per deletion, and again for the next one', async () => {
    const media = [await aMedium(), await aMedium(), await aMedium()]
    for (const { id } of media) await anEntry('blog', { cover: id })
    const find = vi.spyOn(payload, 'find')
    const scans = () => find.mock.calls.filter(([args]) => args.collection === 'series' && !args.where).length

    await deleteMany(elementAt(media, 0))
    const once = scans()
    await deleteMany(...media)

    expect(once).toBeGreaterThan(0)
    expect(scans()).toBe(2 * once)
    find.mockRestore()
  })
})

it('deleting a folder leaves its media alone', async () => {
  const folder = await payload.create({
    collection: 'payload-folders' as never,
    data: { name: randomUUID(), folderType: ['media'] } as never,
  })
  const media = await aMedium()
  await payload.update({ collection: 'media', id: media.id, data: { folder: (folder as { id: number }).id } as never })

  expect((await rest(editor, 'DELETE', `/payload-folders/${(folder as { id: number }).id}`)).status).toBe(200)
  await expectUntouched(media)
})
