/**
 * "Bearbeiten" on the public site (S5.8): only a logged-in person who may change
 * exactly this entry gets the button, and it leads to that entry in the CMS.
 */
import { randomUUID } from 'node:crypto'
import type { Payload } from 'payload'
import { isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

let requestHeaders = new Headers()
let draftCookie = false
vi.mock('next/headers', () => ({
  draftMode: async () => ({ isEnabled: draftCookie }),
  headers: async () => requestHeaders,
}))

import { EditButton } from '@/components/EditButton'
import type { EditTarget } from '@/lib/editHref'
import { setErrorLog } from '@/plugins/errorLog/instance'
import { aLogin, type Login } from '../helpers/cmsRest'
import { elementAt } from '../helpers/elementAt'
import { anEntry, type Slug } from '../helpers/entries'
import { anErrorLog } from '../helpers/errorLog'

const ALL: Slug[] = ['blog', 'events', 'series', 'pages', 'workshops']

let payload: Payload
let editor: Login
let reviewer: Login
let mcpKey: string

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  // The rights of the seeded roles (src/seed/rbac.ts).
  editor = await aLogin(payload, 'edit-button-editor', ['blog:update', 'events:update'])
  reviewer = await aLogin(payload, 'edit-button-reviewer', [...ALL.map((c) => `${c}:update`), 'editorial:review'])
  mcpKey = randomUUID()
  await payload.create({
    collection: 'payload-mcp-api-keys' as never,
    data: { label: 'Claude edit button', enableAPIKey: true, apiKey: mcpKey, user: reviewer.id } as never,
  })
})

const anonymous = () => {
  requestHeaders = new Headers({ 'sec-fetch-site': 'none' })
  draftCookie = false
}
/** What a browser sends when somebody opens a page of the site. */
const cookie = (token: string) =>
  new Headers({ cookie: `theme=x; payload-token=${token}`, 'sec-fetch-site': 'same-origin' })
const as = (login: Login) => {
  requestHeaders = cookie(login.token)
}

beforeEach(anonymous)
afterEach(() => vi.unstubAllEnvs())

const button = async (target: EditTarget) => renderToStaticMarkup(await EditButton({ target }))
const hrefIn = (html: string) => /href="([^"]*)"/.exec(html)?.[1]

describe('who sees the button', () => {
  it('leads an editor to exactly this entry, in the same tab, with a name for screen readers', async () => {
    const id = await anEntry('blog', {})
    as(editor)
    const html = await button({ collection: 'blog', id })
    expect(hrefIn(html)).toBe(`/admin/collections/blog/${id}`)
    expect(html).toContain('Bearbeiten')
    expect(html).not.toContain('target=')
  })

  it.each(ALL)('shows a reviewer the button on %s', async (collection) => {
    const id = await anEntry(collection, {})
    as(reviewer)
    expect(hrefIn(await button({ collection, id }))).toBe(`/admin/collections/${collection}/${id}`)
  })

  it.each(['series', 'pages', 'workshops'] as const)('shows an editor nothing on %s, read-only for them', async (c) => {
    const id = await anEntry(c, {})
    as(editor)
    expect(await button({ collection: c, id })).toBe('')
  })

  it('asks the rule for this one entry, also when it answers with a condition', async () => {
    const mine = await anEntry('blog', { title: 'Mein Beitrag' })
    const other = await anEntry('blog', { title: 'Anderer Beitrag' })
    const access = payload.collections.blog.config.access
    const original = access.update
    access.update = () => ({ title: { equals: 'Mein Beitrag' } })
    try {
      as(editor)
      expect(await button({ collection: 'blog', id: mine })).not.toBe('')
      expect(await button({ collection: 'blog', id: other })).toBe('')
    } finally {
      access.update = original
    }
  })

  it('opens the hero settings from the start page', async () => {
    as(editor)
    expect(hrefIn(await button({ global: 'heroSettings' }))).toBe('/admin/globals/heroSettings')
  })

  it('follows the configured address of the CMS', async () => {
    const id = await anEntry('blog', {})
    const { routes } = payload.config
    const original = routes.admin
    routes.admin = '/cms'
    try {
      as(editor)
      expect(hrefIn(await button({ collection: 'blog', id }))).toBe(`/cms/collections/blog/${id}`)
    } finally {
      routes.admin = original
    }
  })
})

describe('who does not', () => {
  it('a visitor, without a login check or a database query', async () => {
    const id = await anEntry('blog', {})
    const auth = vi.spyOn(payload, 'auth')
    const reads = [vi.spyOn(payload, 'find'), vi.spyOn(payload, 'findByID'), vi.spyOn(payload.db, 'findOne')]
    try {
      expect(await button({ collection: 'blog', id })).toBe('')
      expect(await button({ global: 'heroSettings' })).toBe('')
      for (const spy of [auth, ...reads]) expect(spy).not.toHaveBeenCalled()
    } finally {
      vi.restoreAllMocks()
    }
  })

  it.each([
    ['garbage', 'not-a-real-token'],
    ['a broken encoding', '%E0%A4%A'],
    ['empty', ''],
    [
      'expired',
      // {"id":1,"collection":"users","email":"a@test.de","exp":1}, signature does not matter
      'eyJhbGciOiJIUzI1NiJ9.eyJpZCI6MSwiY29sbGVjdGlvbiI6InVzZXJzIiwiZW1haWwiOiJhQHRlc3QuZGUiLCJleHAiOjF9.AAAA',
    ],
  ])('a login cookie that is %s: a normal page, nothing on the errors page', async (_, token) => {
    const id = await anEntry('blog', {})
    const { log, stored } = anErrorLog()
    setErrorLog(log)
    try {
      requestHeaders = cookie(token)
      expect(await button({ collection: 'blog', id })).toBe('')
      expect(stored()).toBe('')
    } finally {
      setErrorLog(undefined)
      log.close()
    }
  })

  it('a login cookie another site sends along', async () => {
    const id = await anEntry('blog', {})
    requestHeaders = new Headers({ cookie: `payload-token=${editor.token}`, origin: 'https://evil.example' })
    expect(await button({ collection: 'blog', id })).toBe('')
  })

  it('an MCP key', async () => {
    const id = await anEntry('blog', {})
    requestHeaders = new Headers({
      Authorization: `payload-mcp-api-keys API-Key ${mcpKey}`,
      cookie: 'payload-token=x',
    })
    expect(await button({ collection: 'blog', id })).toBe('')
    expect(await button({ global: 'heroSettings' })).toBe('')
  })

  // Second layer, as in mcp.test.ts: should a Payload update ever let the key log in as itself.
  it('an account that is not a person', async () => {
    vi.spyOn(payload, 'auth').mockResolvedValue({ user: { id: 1, collection: 'payload-mcp-api-keys' } } as never)
    try {
      as(editor)
      expect(await button({ global: 'heroSettings' })).toBe('')
    } finally {
      vi.restoreAllMocks()
    }
  })

  it('the static site, even with a login cookie', async () => {
    const id = await anEntry('blog', {})
    vi.stubEnv('STATIC_EXPORT', 'true')
    as(reviewer)
    expect(await button({ collection: 'blog', id })).toBe('')
    expect(await button({ global: 'heroSettings' })).toBe('')
  })
})

/** The buttons a page puts out (they are server components, so nothing below them has run yet). */
const buttonsIn = (node: ReactNode): ReactElement<{ target: EditTarget }>[] => {
  if (Array.isArray(node)) return node.flatMap(buttonsIn)
  if (!isValidElement<{ children?: ReactNode }>(node)) return []
  if (node.type === EditButton) return [node as unknown as ReactElement<{ target: EditTarget }>]
  return buttonsIn(node.props.children)
}

const PAGES = {
  blog: () => import('@/app/(frontend)/blog/[slug]/page'),
  events: () => import('@/app/(frontend)/events/[slug]/page'),
  series: () => import('@/app/(frontend)/events/reihe/[slug]/page'),
  pages: () => import('@/app/(frontend)/[slug]/page'),
  workshops: () => import('@/app/(frontend)/werkzeug/[slug]/page'),
}
const open = async (collection: Slug, slug: string) => {
  const { default: Page } = await PAGES[collection]()
  return buttonsIn(await Page({ params: Promise.resolve({ slug }) }))
}

describe('which pages have it', () => {
  it.each(ALL)('the page of one entry in %s, for that entry', async (collection) => {
    const slug = randomUUID()
    const id = await anEntry(collection, { slug })
    const found = await open(collection, slug)
    expect(found.map((b) => b.props.target)).toEqual([{ collection, id }])
  })

  it('the start page', async () => {
    const { default: StartPage } = await import('@/app/(frontend)/page')
    expect(buttonsIn(await StartPage()).map((b) => b.props.target)).toEqual([{ global: 'heroSettings' }])
  })

  it('not an unpublished entry: its page stays a 404, also for an editor', async () => {
    const slug = randomUUID()
    await anEntry('blog', { slug, _status: 'draft' }, { draft: true })
    as(editor)
    await expect(open('blog', slug)).rejects.toMatchObject({ digest: expect.stringContaining('404') })
  })

  it('an unpublished entry in the preview', async () => {
    const slug = randomUUID()
    const id = await anEntry('blog', { slug, _status: 'draft' }, { draft: true })
    as(editor)
    draftCookie = true
    const found = elementAt(await open('blog', slug), 0)
    expect(hrefIn(await button(found.props.target))).toBe(`/admin/collections/blog/${id}`)
  })
})
