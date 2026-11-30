/**
 * S1.10 (Tier B, Payload Local API on a throwaway SQLite DB): every photo
 * records whether recognisable people are shown with consent. Whoever uploads
 * a new photo must answer; old and seeded photos show the question as open.
 */
import { randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import type { Payload } from 'payload'
import sharp from 'sharp'
import { beforeAll, describe, expect, it } from 'vitest'
import { checkPeople } from '@/fields/peopleConsent'
import type { Media, User } from '@/payload-types'

let payload: Payload
let editor: User & { collection: 'users' }

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  const user = await payload.create({
    collection: 'users',
    data: { email: `people-${randomUUID()}@test.de`, password: 'local-password' } as never,
  })
  editor = { ...(user as User), collection: 'users' }
})

const jpeg = () =>
  sharp({ create: { width: 20, height: 20, channels: 3, background: '#888' } })
    .jpeg()
    .toBuffer()
const PDF = () => readFile(path.resolve(process.cwd(), 'uploads', 'satzung.pdf'))

const upload = async (
  data: Record<string, unknown>,
  { asEditor = true, file }: { asEditor?: boolean; file?: { data: Buffer; mimetype: string; ext: string } } = {},
) => {
  const f = file ?? { data: await jpeg(), mimetype: 'image/jpeg', ext: 'jpg' }
  return (await payload.create({
    collection: 'media',
    data: { alt: 'Testbild', ...data } as never,
    file: { data: f.data, mimetype: f.mimetype, name: `people-${randomUUID()}.${f.ext}`, size: f.data.length },
    ...(asEditor ? { user: editor } : {}),
  })) as Media
}

describe('people on photos (S1.10)', () => {
  it('refuses a new photo from an editor without the answer, and says what consent must cover', async () => {
    await expect(upload({})).rejects.toThrow(/Personen auf dem Bild/)
    const err = await upload({}).catch((e: { data?: { errors?: { message: string }[] } }) => e)
    const message = (err as { data?: { errors?: { message: string }[] } }).data?.errors?.[0]?.message ?? ''
    expect(message).toMatch(/Einwilligung/)
    expect(message).toMatch(/Website, Instagram, Facebook, LinkedIn/)
    expect(message).toMatch(/Kindern willigen die Eltern ein/)
  })

  it('does not accept "open" for a new photo', async () => {
    await expect(upload({ people: 'open' })).rejects.toThrow(/Personen auf dem Bild/)
  })

  it.each(['none', 'consent'] as const)('stores the answer "%s"', async (people) => {
    expect((await upload({ people })).people).toBe(people)
  })

  it('asks nothing for a PDF', async () => {
    const doc = await upload({}, { file: { data: await PDF(), mimetype: 'application/pdf', ext: 'pdf' } })
    expect(doc.people ?? null).toBeNull()
  })

  it('marks photos added without a user (seeds, scripts) as open', async () => {
    expect((await upload({}, { asEditor: false })).people).toBe('open')
  })

  it('lets an editor edit an open photo without answering yet, but not reset an answer to open', async () => {
    const old = await upload({}, { asEditor: false })
    const edited = (await payload.update({
      collection: 'media',
      id: old.id,
      data: { alt: 'Neuer Alt-Text' },
      user: editor,
    })) as Media
    expect(edited.people).toBe('open')

    const answered = await upload({ people: 'none' })
    await expect(
      payload.update({ collection: 'media', id: answered.id, data: { people: 'open' } as never, user: editor }),
    ).rejects.toThrow(/Personen auf dem Bild/)
  })
})

describe('checkPeople', () => {
  const photo = { mimeType: 'image/jpeg', hasUser: true }
  it.each([
    ['new photo, no answer', undefined, { ...photo, operation: 'create' }, false],
    ['new photo, open', 'open', { ...photo, operation: 'create' }, false],
    ['new photo, none', 'none', { ...photo, operation: 'create' }, true],
    ['new photo, consent', 'consent', { ...photo, operation: 'create' }, true],
    ['old open photo stays open', 'open', { ...photo, operation: 'update', previous: 'open' }, true],
    ['answered photo back to open', 'open', { ...photo, operation: 'update', previous: 'none' }, false],
    ['seed without user', undefined, { ...photo, hasUser: false, operation: 'create' }, true],
    ['PDF', undefined, { mimeType: 'application/pdf', hasUser: true, operation: 'create' }, true],
    ['SVG logo', undefined, { mimeType: 'image/svg+xml', hasUser: true, operation: 'create' }, true],
  ])('%s', (_name, value, ctx, ok) => {
    expect(checkPeople(value, ctx) === true).toBe(ok)
  })
})
