/**
 * The hero prism has the right depth before any script runs. A fixed desktop
 * depth made the start page ~70 px too wide on phones until hydration, and an
 * iPhone kept it draggable sideways (Falk, 2026-12-24).
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { HeroComponent } from '@/blocks/Hero/Component'
import { fallbackBlogFace, fallbackEventFace } from '@/lib/mappers'

describe('hero before hydration', () => {
  const html = renderToStaticMarkup(
    createElement(HeroComponent, { faces: [fallbackBlogFace, fallbackBlogFace, fallbackEventFace] }),
  )

  it('takes the prism depth from the viewport width', () => {
    expect(html).toContain('[--tz:calc((100vw_-_52px)_*_0.2887)]')
  })

  it('sets no fixed depth inline, which would override it', () => {
    expect(html).not.toMatch(/style="[^"]*--tz:/)
  })
})
