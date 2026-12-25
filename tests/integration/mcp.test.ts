/**
 * Claude via MCP (Tier B, Payload on a throwaway SQLite DB).
 *
 * Drives the real `/api/mcp` endpoint handler with real API keys. Claude acts
 * with the key owner's own rights, only ever writes drafts, can't publish,
 * approve or delete, and does nothing without a valid key. A key used directly
 * against REST (as its own principal) counts as nobody.
 */
import { randomUUID } from 'node:crypto'
import type { Payload, PayloadRequest } from 'payload'
import { createLocalReq } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'
import { guideMarkdown } from '@/plugins/mcp/guide'
import { RICH_TEXT_EXAMPLE } from '@/plugins/mcp/guide/fields'

let payload: Payload

type Doc = Record<string, unknown> & { id: number | string }
type ToolResult = { isError?: boolean; content?: { text: string }[] }

/** A user with exactly these RBAC permissions, plus an MCP key bound to them. */
const aUserWithKey = async (label: string, permissionNames: string[]) => {
  const permissions: Array<number | string> = []
  for (const name of permissionNames) {
    const found = await payload.find({ collection: 'permissions' as never, where: { name: { equals: name } } })
    const perm = (found.docs[0] ??
      (await payload.create({ collection: 'permissions' as never, data: { type: 'single', name } as never }))) as Doc
    permissions.push(perm.id)
  }
  const role = (await payload.create({
    collection: 'roles' as never,
    data: { name: `mcp-${label}-${randomUUID()}`, permissions } as never,
  })) as unknown as Doc
  const user = (await payload.create({
    collection: 'users',
    data: { email: `mcp-${label}-${randomUUID()}@test.de`, password: 'local-password', roles: [role.id] } as never,
  })) as unknown as Doc
  const key = randomUUID()
  const sessionUser = {
    ...(await payload.findByID({ collection: 'users', id: user.id, depth: 2 })),
    collection: 'users',
  }
  // Created the way the admin does it: by the user themselves, defaults applied.
  await payload.create({
    collection: 'payload-mcp-api-keys' as never,
    data: { label: `Claude ${label}`, enableAPIKey: true, apiKey: key } as never,
    user: sessionUser,
    overrideAccess: false,
  })
  return { user, key }
}

const EDITOR_PERMS = ['blog:create', 'blog:read', 'blog:update', 'events:create', 'events:read', 'events:update']
const REVIEWER_PERMS = [
  ...EDITOR_PERMS,
  'pages:create',
  'pages:read',
  'pages:update',
  'workshops:read',
  'workshops:update',
  'editorial:review',
]

/** One JSON-RPC call to the MCP endpoint, as an MCP client sends it. */
const mcp = async (key: string | null, method: string, params: Record<string, unknown> = {}) => {
  const endpoint = payload.config.endpoints.find((e) => e.path === '/mcp' && e.method === 'post')
  if (!endpoint) throw new Error('no /mcp endpoint')
  const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' })
  if (key) headers.set('Authorization', `Bearer ${key}`)
  const req = (await createLocalReq({}, payload)) as PayloadRequest
  Object.assign(req, {
    url: 'http://localhost:3000/api/mcp',
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  try {
    const res = await endpoint.handler(req)
    const text = await res.text()
    const json = text.startsWith('{') ? text : (text.match(/^data: (.*)$/m)?.[1] ?? '{}')
    return { status: res.status, body: JSON.parse(json) as { result?: Record<string, unknown>; error?: unknown } }
  } catch (err) {
    return { status: (err as { status?: number }).status ?? 500, body: {} }
  }
}

const callTool = async (key: string, name: string, args: Record<string, unknown>) => {
  const res = await mcp(key, 'tools/call', { name, arguments: args })
  return res.body.result as ToolResult
}

const findBySlug = async (collection: 'blog' | 'events' | 'pages' | 'workshops', slug: string, draft = false) =>
  (await payload.find({ collection, where: { slug: { equals: slug } }, draft, depth: 0, limit: 1 }))
    .docs[0] as unknown as Doc | undefined

let editor: Awaited<ReturnType<typeof aUserWithKey>>
let reviewer: Awaited<ReturnType<typeof aUserWithKey>>

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  editor = await aUserWithKey('editor', EDITOR_PERMS)
  reviewer = await aUserWithKey('reviewer', REVIEWER_PERMS)
})

describe('Claude via MCP', () => {
  it('does nothing without a valid key', async () => {
    expect((await mcp(null, 'tools/list')).status).toBe(401)
    expect((await mcp('not-a-key', 'tools/list')).status).toBe(401)
  })

  it('offers create, update and find for content, find for media, and no delete', async () => {
    const res = await mcp(editor.key, 'tools/list')
    const names = ((res.body.result?.tools ?? []) as { name: string }[]).map((t) => t.name)

    expect(names).toEqual(expect.arrayContaining(['createBlog', 'updateBlog', 'findBlog', 'createEvents', 'findMedia']))
    expect(names.filter((n) => n.startsWith('delete') || n === 'createMedia')).toEqual([])
  })

  it("creates an event from a flyer as a draft under the editor's name, even when asked to publish", async () => {
    const slug = `flyer-${randomUUID()}`
    const result = await callTool(editor.key, 'createEvents', {
      title: 'Löten für Einsteiger',
      slug,
      date: '2026-12-12T17:00:00.000Z',
      _status: 'published',
      reviewStatus: 'approved',
    })

    expect(result.isError).toBeFalsy()
    const draft = await findBySlug('events', slug, true)
    expect(draft?._status).toBe('draft')
    expect(draft?.reviewStatus).toBe('draft')
    expect(draft?.createdBy).toBe(editor.user.id)
    const publicRead = await payload.find({
      collection: 'events',
      where: { slug: { equals: slug } },
      overrideAccess: false,
    })
    expect(publicRead.docs).toEqual([])
  })

  it('keeps a live page live when a reviewer edits it through Claude, and stores the edit as a draft', async () => {
    const slug = `live-${randomUUID()}`
    await payload.create({
      collection: 'pages',
      data: { title: 'Live-Titel', slug, _status: 'published', reviewStatus: 'approved' } as never,
      context: { [EDITORIAL_SKIP]: true },
    })
    const live = (await findBySlug('pages', slug)) as Doc

    const result = await callTool(reviewer.key, 'updatePages', { id: live.id, title: 'Von Claude', draft: false })

    expect(result.isError).toBeFalsy()
    const published = (await findBySlug('pages', slug)) as Doc
    expect(published._status).toBe('published')
    expect(published.title).toBe('Live-Titel')
    const draft = await findBySlug('pages', slug, true)
    expect(draft?.title).toBe('Von Claude')
    // the new draft isn't approved: it waits for an editor to submit it (S9.4)
    expect(draft?.reviewStatus).toBe('draft')
    // S9.5: the start page shows it as an open draft written through Claude
    expect(draft?.lastEditedViaClaude).toBe(true)
  })

  it('fills a live workshop page as a draft, the live page stays as it was (S10.1)', async () => {
    const slug = `werkstatt-${randomUUID()}`
    await payload.create({
      collection: 'workshops',
      data: { title: 'Werkstatt', slug, _status: 'published', reviewStatus: 'approved' } as never,
      context: { [EDITORIAL_SKIP]: true },
    })
    const live = (await findBySlug('workshops', slug)) as Doc

    const result = await callTool(reviewer.key, 'updateWorkshops', {
      id: live.id,
      promise: 'Hier lötest du Schaltungen.',
      draft: false,
    })

    expect(result.isError).toBeFalsy()
    const published = (await findBySlug('workshops', slug)) as Doc & { promise?: string | null }
    expect(published._status).toBe('published')
    expect(published.promise ?? null).toBeNull()
    expect(((await findBySlug('workshops', slug, true)) as Doc & { promise?: string }).promise).toBe(
      'Hier lötest du Schaltungen.',
    )
  })

  it("can't do what the key owner's account can't", async () => {
    const slug = `no-rights-${randomUUID()}`
    const result = await callTool(editor.key, 'createPages', { title: 'Nicht erlaubt', slug })

    expect(result?.isError ?? true).toBe(true)
    expect(await findBySlug('pages', slug, true)).toBeUndefined()
  })
})

describe('the editorial guide (S5.20)', () => {
  it('reaches the AI from three sides: instructions, tool list and tool', async () => {
    const init = await mcp(editor.key, 'initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'test', version: '1' },
    })
    const instructions = String(init.body.result?.instructions)
    expect(instructions.indexOf('redaktionsLeitfaden')).toBeGreaterThan(-1)
    expect(instructions.indexOf('redaktionsLeitfaden')).toBeLessThan(200)
    // Claude Code cuts them at 4,096 characters
    expect(instructions.length).toBeLessThan(3000)

    // not every client passes the instructions on
    const list = await mcp(reviewer.key, 'tools/list')
    const tools = (list.body.result?.tools ?? []) as { name: string; description: string }[]
    const writing = tools.filter((t) => /^(create|update)/.test(t.name))
    expect(writing.length).toBe(10)
    expect(writing.filter((t) => !t.description.includes('redaktionsLeitfaden'))).toEqual([])
    expect(tools.map((t) => t.name)).toContain('redaktionsLeitfaden')
  })

  it('comes as a whole, with the address of this CMS', async () => {
    const result = await callTool(editor.key, 'redaktionsLeitfaden', {})

    const { siteOrigin } = await import('@/lib/requestSecurity')
    expect(result.isError).toBeFalsy()
    expect(result.content?.[0]?.text).toBe(guideMarkdown(siteOrigin(process.env)))
    for (const part of ['Feste Regeln', 'So schreiben wir', 'Felder im CMS', '/skill/msb-cms-bilder/upload.mjs'])
      expect(result.content?.[0]?.text).toContain(part)
  })

  it('shows formatted text the way the CMS accepts it', async () => {
    const slug = `leitfaden-${randomUUID()}`
    const result = await callTool(editor.key, 'createBlog', {
      title: 'Aus dem Leitfaden',
      slug,
      body: RICH_TEXT_EXAMPLE,
    })

    expect(result.content?.[0]?.text).toMatch(/created successfully/)
    const { convertLexicalToPlaintext } = await import('@payloadcms/richtext-lexical/plaintext')
    const body = (await findBySlug('blog', slug, true))?.body as never
    expect(convertLexicalToPlaintext({ data: body })).toMatch(/Komm zur Offenen Tür\.\s+Mitbringen\s+Neugier/)
  })
})

describe('saving without a workshop (S5.20)', () => {
  const REMINDER = /no workshop \(Werkstatt\)/
  const DATE = '2027-03-14T12:00:00.000Z'
  let writer: Awaited<ReturnType<typeof aUserWithKey>>
  let workshopId: number

  beforeAll(async () => {
    writer = await aUserWithKey('writer', [...REVIEWER_PERMS, 'series:create', 'series:read', 'series:update'])
    const workshop = await payload.create({
      collection: 'workshops',
      data: { title: 'Holz', slug: `holz-${randomUUID()}`, _status: 'published', reviewStatus: 'approved' } as never,
      context: { [EDITORIAL_SKIP]: true },
    })
    workshopId = workshop.id as number
  })

  const save = async (tool: string, args: Record<string, unknown>) => {
    const result = await callTool(writer.key, tool, args)
    const text = result.content?.[0]?.text ?? ''
    expect(result.isError).toBeFalsy()
    expect(text).toMatch(/successfully|Multiple documents updated/)
    return { text, id: Number(text.match(/"id":(\d+)/)?.[1]) }
  }
  const unique = (title: string) => ({ title, slug: `${title.toLowerCase()}-${randomUUID()}` })

  it.each([
    ['createBlog', {}],
    ['createEvents', { date: DATE }],
    ['createSeries', {}],
  ])('%s reminds the AI, and not once a workshop is set', async (tool, extra) => {
    expect((await save(tool, { ...unique('Ohne'), ...extra })).text).toMatch(REMINDER)
    expect((await save(tool, { ...unique('Mit'), ...extra, workshops: [workshopId] })).text).not.toMatch(REMINDER)
  })

  it('reminds on a change, until the workshop is there', async () => {
    const { id } = await save('createBlog', unique('Später'))
    expect((await save('updateBlog', { id, subtitle: 'Neu' })).text).toMatch(REMINDER)
    expect((await save('updateBlog', { id, workshops: [workshopId] })).text).not.toMatch(REMINDER)
    expect((await save('updateBlog', { id, subtitle: 'Neuer' })).text).not.toMatch(REMINDER)
  })

  it('knows the workshops even when the answer leaves them out', async () => {
    const args = { ...unique('Auswahl'), workshops: [workshopId], select: { title: true } }
    expect((await save('createBlog', args)).text).not.toMatch(REMINDER)
  })

  it('names only the entries without one when several change', async () => {
    const without = await save('createBlog', unique('Mehrere'))
    const having = await save('createBlog', { ...unique('Mehrere'), workshops: [workshopId] })
    const where = JSON.stringify({ id: { in: [without.id, having.id] } })

    const { text } = await save('updateBlog', { where, subtitle: 'Alle' })
    expect(text).toMatch(new RegExp(`assigned to ID ${without.id}\\.`))
  })

  it("leaves a date alone when its series has none either, else points to the series' workshops", async () => {
    const plain = await save('createSeries', unique('Offen'))
    const wood = await save('createSeries', { ...unique('Holztreff'), workshops: [workshopId] })

    const inPlain = await save('createEvents', { ...unique('Termin'), date: DATE, series: plain.id })
    expect(inPlain.text).not.toMatch(REMINDER)
    const inWood = await save('createEvents', { ...unique('Termin'), date: DATE, series: wood.id })
    expect(inWood.text).toMatch(/has no workshop \(Werkstatt\), but its series does/)
  })

  it('stays quiet when reading, on errors, and for pages', async () => {
    const { id } = await save('createBlog', unique('Lesen'))
    expect((await callTool(writer.key, 'findBlog', { id })).content?.[0]?.text).not.toMatch(REMINDER)
    const refused = await callTool(writer.key, 'updateBlog', { id: 999_999, subtitle: 'x' })
    expect(refused.content?.[0]?.text).toMatch(/Error/)
    expect(refused.content?.[0]?.text).not.toMatch(REMINDER)
    expect((await save('createPages', unique('Seite'))).text).not.toMatch(REMINDER)
  })
})

describe('uploading media through Claude', () => {
  // 1x1 transparent PNG
  const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

  it('offers uploadMedia', async () => {
    const res = await mcp(editor.key, 'tools/list')
    const names = ((res.body.result?.tools ?? []) as { name: string }[]).map((t) => t.name)

    expect(names).toContain('uploadMedia')
  })

  it('uploads a base64 image with a safe name and the Claude marker', async () => {
    const result = await callTool(editor.key, 'uploadMedia', {
      alt: 'Ein Pixel',
      data: PNG,
      filename: '../Werkstatt Foto.jpeg',
      people: 'none',
    })

    expect(result.isError).toBeFalsy()
    const id = Number(result.content?.[0]?.text.match(/media (\d+)/)?.[1])
    const media = (await payload.findByID({ collection: 'media', id })) as unknown as Doc
    expect(media.filename).toMatch(/^werkstatt-foto(-\d+)?\.png$/)
    expect(media.mimeType).toBe('image/png')
    expect(media.uploadedByClaude).toBe(true)
  })

  it('marks an AI image with the KI label the site draws, and leaves other uploads unmarked', async () => {
    const ai = await callTool(editor.key, 'uploadMedia', {
      alt: 'KI-Bild',
      data: PNG,
      aiLabel: 'generated',
      people: 'none',
    })
    const plain = await callTool(editor.key, 'uploadMedia', { alt: 'Foto', data: PNG, people: 'none' })
    const idOf = (r: ToolResult) => Number(r.content?.[0]?.text.match(/media (\d+)/)?.[1])

    expect(((await payload.findByID({ collection: 'media', id: idOf(ai) })) as unknown as Doc).aiLabel).toBe(
      'generated',
    )
    expect(((await payload.findByID({ collection: 'media', id: idOf(plain) })) as unknown as Doc).aiLabel).toBe('none')
  })

  it('asks about recognisable people before it uploads a photo (S1.10)', async () => {
    const before = (await payload.find({ collection: 'media', limit: 0 })).totalDocs
    const refused = await callTool(editor.key, 'uploadMedia', { alt: 'Gruppenfoto', data: PNG })

    expect(refused.isError).toBe(true)
    expect(refused.content?.[0]?.text).toMatch(/people is required.*Einwilligung/s)
    expect((await payload.find({ collection: 'media', limit: 0 })).totalDocs).toBe(before)

    const ok = await callTool(editor.key, 'uploadMedia', { alt: 'Gruppenfoto', data: PNG, people: 'consent' })
    const id = Number(ok.content?.[0]?.text.match(/media (\d+)/)?.[1])
    expect(((await payload.findByID({ collection: 'media', id })) as unknown as Doc).people).toBe('consent')
  })

  it('refuses SVG and other files that are not an image or PDF', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>').toString(
      'base64',
    )
    const before = (await payload.find({ collection: 'media', limit: 0 })).totalDocs

    const result = await callTool(editor.key, 'uploadMedia', { alt: 'x', data: svg, filename: 'logo.svg' })

    expect(result.isError).toBe(true)
    expect((await payload.find({ collection: 'media', limit: 0 })).totalDocs).toBe(before)
  })

  it('refuses a URL into the internal network', async () => {
    const result = await callTool(editor.key, 'uploadMedia', { alt: 'x', url: 'https://169.254.169.254/latest' })

    expect(result.isError).toBe(true)
    expect(result.content?.[0]?.text).toMatch(/non-public/)
  })

  it('leaves uploads made in the admin unmarked', async () => {
    const media = (await payload.create({
      collection: 'media',
      data: { alt: 'Admin-Upload' } as never,
      file: { data: Buffer.from(PNG, 'base64'), mimetype: 'image/png', name: 'admin.png', size: 70 },
    })) as unknown as Doc

    expect(media.uploadedByClaude).toBe(false)
  })
})
describe('previewing a draft through Claude', () => {
  const tokenOf = (result: ToolResult) => {
    const url = result.content?.[0]?.text.match(/https?:\/\/\S+/)?.[0]
    return new URL(url ?? 'http://invalid').searchParams.get('t') ?? ''
  }
  const aDraftPost = async (title: string) =>
    (await payload.create({
      collection: 'blog',
      data: { title, slug: `preview-${randomUUID()}`, _status: 'draft', reviewStatus: 'draft' } as never,
      context: { [EDITORIAL_SKIP]: true },
    })) as unknown as Doc

  it('offers previewLink', async () => {
    const res = await mcp(editor.key, 'tools/list')
    const names = ((res.body.result?.tools ?? []) as { name: string }[]).map((t) => t.name)

    expect(names).toContain('previewLink')
  })

  it('gives a link to /preview/link that shows the latest draft of exactly that post', async () => {
    const post = await aDraftPost('Erster Stand')
    const other = await aDraftPost('Fremder Entwurf')
    await callTool(editor.key, 'updateBlog', { id: post.id, title: 'Neuer Stand', draft: true })

    const result = await callTool(editor.key, 'previewLink', { collection: 'blog', id: post.id })

    expect(result.isError).toBeFalsy()
    expect(result.content?.[0]?.text).toMatch(/\/preview\/link\?t=/)
    const { findByPreviewToken } = await import('@/lib/publicData')
    const found = await findByPreviewToken(tokenOf(result), new Date())
    expect(found?.collection).toBe('blog')
    expect(found?.doc.id).toBe(post.id)
    expect(found?.doc.title).toBe('Neuer Stand')
    expect(found?.doc.id).not.toBe(other.id)
  })

  it('stops working after 15 minutes', async () => {
    const post = await aDraftPost('Läuft ab')
    const result = await callTool(editor.key, 'previewLink', { collection: 'blog', id: post.id })
    const { findByPreviewToken } = await import('@/lib/publicData')

    expect(await findByPreviewToken(tokenOf(result), new Date(Date.now() + 14 * 60_000))).toBeDefined()
    expect(await findByPreviewToken(tokenOf(result), new Date(Date.now() + 16 * 60_000))).toBeUndefined()
  })

  it("won't make a link for a post that doesn't exist", async () => {
    const result = await callTool(editor.key, 'previewLink', { collection: 'blog', id: 999_999 })

    expect(result?.isError ?? true).toBe(true)
    expect(result?.content?.[0]?.text ?? '').not.toMatch(/preview\/link/)
  })

  it("won't make a link for pages or other collections", async () => {
    const result = await callTool(reviewer.key, 'previewLink', { collection: 'users', id: 1 })

    expect(result?.isError ?? true).toBe(true)
  })
})

describe('when someone leaves', () => {
  it('deleting their CMS account also removes their keys, and the key stops working', async () => {
    const leaver = await aUserWithKey('leaver', EDITOR_PERMS)

    await payload.delete({ collection: 'users', id: leaver.user.id })

    const keys = await payload.find({
      collection: 'payload-mcp-api-keys' as never,
      where: { user: { equals: leaver.user.id } },
    })
    expect(keys.totalDocs).toBe(0)
    expect((await mcp(leaver.key, 'tools/list')).status).toBe(401)
  })
})

describe('an MCP key used directly against REST', () => {
  it('logs nobody in', async () => {
    const { user } = await payload.auth({
      headers: new Headers({ Authorization: `payload-mcp-api-keys API-Key ${editor.key}` }),
    })

    expect(user).toBeNull()
  })

  // Second layer, should a Payload update ever let the key log in as itself:
  // a principal from another auth collection counts as nobody for writes.
  it('would count as nobody for settings, media and folders', async () => {
    const asKey = { user: { id: 1, collection: 'payload-mcp-api-keys' } as never, overrideAccess: false } as const

    await expect(payload.updateGlobal({ slug: 'siteSettings', data: {} as never, ...asKey })).rejects.toThrow(
      /keine Berechtigung/i,
    )
    await expect(
      payload.create({ collection: 'payload-folders' as never, data: { name: 'Key-Ordner' } as never, ...asKey }),
    ).rejects.toThrow(/keine Berechtigung/i)
    await expect(
      payload.create({ collection: 'media', data: { alt: 'x' } as never, filePath: undefined, ...asKey }),
    ).rejects.toThrow(/keine Berechtigung/i)
  })
})

describe('key lifetime (S2.6)', () => {
  const keyDoc = async (label: string) =>
    (
      await payload.find({
        collection: 'payload-mcp-api-keys' as never,
        where: { label: { equals: `Claude ${label}` } },
        overrideAccess: true,
        limit: 1,
      })
    ).docs[0] as unknown as Doc & { lastUsedAt?: string | null }

  it('shows when a key was last used', async () => {
    const owner = await aUserWithKey('stamp', EDITOR_PERMS)
    expect((await keyDoc('stamp')).lastUsedAt ?? null).toBeNull()

    expect((await mcp(owner.key, 'tools/list')).status).toBe(200)

    const stamped = (await keyDoc('stamp')).lastUsedAt
    expect(stamped).toBeTruthy()
    expect(Date.now() - new Date(stamped as string).getTime()).toBeLessThan(60_000)
  })

  it('stops working after its end date, and works before it', async () => {
    const owner = await aUserWithKey('expiring', EDITOR_PERMS)
    const doc = await keyDoc('expiring')
    const setEnd = (expiresAt: string) =>
      payload.update({
        collection: 'payload-mcp-api-keys' as never,
        id: doc.id,
        data: { expiresAt } as never,
        overrideAccess: true,
      })

    await setEnd(new Date(Date.now() + 86_400_000).toISOString())
    expect((await mcp(owner.key, 'tools/list')).status).toBe(200)

    await setEnd(new Date(Date.now() - 1000).toISOString())
    expect((await mcp(owner.key, 'tools/list')).status).toBe(401)
  })
})
