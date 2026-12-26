/**
 * S9.11: what a chat shows for a shared CMS link. Every admin page gets the
 * MakerSpace card, and none names a draft or a file.
 */
import { registerHooks } from 'node:module'
import type { Metadata } from 'next'
import type { Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'
import { EDITORIAL_SKIP } from '@/plugins/editorial/types'

// Payload's admin code runs outside the test bundle, so Node itself has to skip
// its styles and pictures, and there is no request to read headers from.
registerHooks({
  load(url, context, nextLoad) {
    const source = /\.(css|scss|svg|png|jpe?g)$/.test(url)
      ? 'export default {}'
      : url.endsWith('/next/headers.js') &&
        'export const headers = async () => new Headers(); export const cookies = async () => new Map()'
    return source ? { format: 'module', source, shortCircuit: true } : nextLoad(url, context)
  },
})

const TITLE = 'Geheimer Entwurf 4711'
let payload: Payload
let draftId: number | string

const metaFor = async (route: string): Promise<Metadata> => {
  const { generatePageMetadata } = await import('@payloadcms/next/views')
  const segments = route.split('/').filter(Boolean)
  return generatePageMetadata({
    config: Promise.resolve(payload.config),
    params: Promise.resolve({ segments }),
    searchParams: Promise.resolve({}),
  })
}

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  const doc = await payload.create({
    collection: 'blog',
    draft: true,
    data: { title: TITLE, slug: 'geheimer-entwurf-4711' } as never,
    context: { [EDITORIAL_SKIP]: true },
  })
  draftId = doc.id
})

describe('link preview of CMS pages', () => {
  it.each([
    '',
    'login',
    'account',
    'hilfe',
    'statistik',
    'backups',
    'fehler',
    'forgot',
    'logout',
    'browse-by-folder',
    'collections/blog',
    'collections/blog/create',
    'collections/blog/ID',
    'collections/blog/ID/versions',
    'collections/blog/ID/versions/1',
    'collections/media/1',
    'globals/hero-settings',
  ])('/admin/%s shows the MakerSpace card and no content', async (route) => {
    const meta = await metaFor(route.replace('ID', String(draftId)))
    const og = meta.openGraph as { title: string; description: string; siteName: string; images?: unknown }
    expect(og.siteName).toBe('MakerSpace Bonn')
    expect(og.title).toContain('MakerSpace Bonn')
    expect(og.images).toBeUndefined()
    const shown = JSON.stringify([meta.title, meta.description, og, meta.twitter])
    expect(shown).not.toContain(TITLE)
    expect(shown).not.toMatch(/payload/i)
  })

  it('says what the help page is', async () => {
    const meta = await metaFor('hilfe')
    expect(meta.title).toBe('Hilfe zum CMS · MakerSpace Bonn')
    expect(meta.openGraph?.title).toBe('Hilfe zum CMS · MakerSpace Bonn')
  })
})
