/**
 * The start page's photo line: the newest blog posts as polaroids, with a
 * light chain at Christmas.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PhotoLine } from '@/components/blog/PhotoLine'
import type { Blog } from '@/payload-types'

const aPost = (id: number, overrides: Partial<Blog> = {}) =>
  ({
    id,
    title: `Beitrag ${id}`,
    slug: `beitrag-${id}`,
    publishedAt: '2026-12-16T09:00:00.000Z',
    author: 'Heribert',
    excerpt: `Anriss ${id}`,
    cover: { id, url: `/api/media/file/${id}.jpg`, alt: `Foto ${id}`, aiLabel: 'none' },
    ...overrides,
  }) as Blog

const render = (posts: Blog[], lights = false) => renderToStaticMarkup(createElement(PhotoLine, { posts, lights }))
const four = [1, 2, 3, 4].map((id) => aPost(id))
const GLOW = 'light-glow-red'

describe('photo line', () => {
  it('shows each post with date, author and a link named by its title', () => {
    const html = render(four)
    expect(html.match(/<li/g)).toHaveLength(4)
    expect(html).toContain('16. Dez. 2026 · Heribert')
    expect(html).toMatch(/<a[^>]*href="\/blog\/beitrag-2"[^>]*>Beitrag 2<\/a>/)
    expect(html).toContain('href="/blog"')
  })

  it('hangs up the first lines of a post without a photo', () => {
    expect(render([aPost(1, { cover: null })])).toContain('Anriss 1')
    expect(render([aPost(1)])).not.toContain('Anriss 1')
  })

  it('keeps the KI label on AI images', () => {
    const cover = { ...(aPost(1).cover as object), aiLabel: 'generated' } as Blog['cover']
    expect(render([aPost(1, { cover })])).toContain('KI · Bild generiert')
  })

  it('wears the lights only in season, and only around four polaroids', () => {
    expect(render(four, true)).toContain(GLOW)
    expect(render(four, false)).not.toContain(GLOW)
    expect(render(four.slice(0, 3), true)).not.toContain(GLOW)
  })

  it('disappears without posts', () => {
    expect(render([])).toBe('')
  })
})
