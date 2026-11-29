/**
 * Photos dropped into a rich text (blog, events, pages) are framed like the
 * cover: rounded, never taller than MAX_H.
 * The whole photo stays visible: a tall one gets narrower, not cropped.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { INLINE_IMAGE_MAX_H, InlineImage, type InlineImageMedia } from '@/components/InlineImage'

const aPhoto = (overrides: Partial<InlineImageMedia> = {}): InlineImageMedia => ({
  url: '/api/media/file/werkstatt.jpg',
  alt: 'Werkbank mit Wolle',
  width: 1600,
  height: 1200,
  mimeType: 'image/jpeg',
  ...overrides,
})

const render = (media: InlineImageMedia) => renderToStaticMarkup(createElement(InlineImage, { media }))

describe('InlineImage', () => {
  it('keeps the photo in its own aspect ratio', () => {
    expect(render(aPhoto())).toContain('aspect-ratio:1600 / 1200')
  })

  it('caps the width so the photo is never taller than the max height', () => {
    // 4:5 portrait: 420 px high → 336 px wide
    const html = render(aPhoto({ width: 1280, height: 1600 }))
    expect(html).toContain(`max-width:${(INLINE_IMAGE_MAX_H * 1280) / 1600}px`)
  })

  it('keeps the alt text on the image, not as a visible caption', () => {
    const html = render(aPhoto())
    expect(html).toContain('alt="Werkbank mit Wolle"')
    expect(html).not.toContain('<figcaption')
  })

  it('falls back to a 4:3 frame when the size is unknown', () => {
    expect(render(aPhoto({ width: null, height: null }))).toContain('aspect-ratio:4 / 3')
  })
})
