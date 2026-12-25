/**
 * S5.20: people read the same guide as the AIs, at /admin/hilfe/ki-leitfaden,
 * and only with a CMS login.
 */
import { registerHooks } from 'node:module'
import type { AdminViewServerProps } from 'payload'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { GuideText } from '@/plugins/help/components/GuideText'
import { guideChapters, guideMarkdown } from '@/plugins/mcp/guide'

// Payload's admin code runs outside the test bundle, so Node itself has to skip its styles and pictures.
registerHooks({
  load(url, context, nextLoad) {
    return /\.(css|scss|svg|png|jpe?g)$/.test(url)
      ? { format: 'module', source: 'export default {}', shortCircuit: true }
      : nextLoad(url, context)
  },
})

const ORIGIN = 'https://cms.test'
const words = (text: string) => text.replace(/[`#\s]|^- /gm, '')

describe('the guide on the help page', () => {
  it('says exactly what the AI gets', () => {
    const html = renderToStaticMarkup(<GuideText chapters={guideChapters(ORIGIN)} />)
    const shown = html
      .replace(/<[^>]+>/g, '')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
      .replaceAll('&#x27;', "'")
      .replaceAll('&amp;', '&')

    const forAi = guideMarkdown(ORIGIN).replace(/^# .*$/m, '')
    expect(words(shown)).toBe(words(forAi))
    expect(html).toContain('<a href="https://makerspacebonn.github.io/msb-styleguide/#sprache">')
  })

  it.each([
    ['nobody', null],
    ['an AI key as itself', { id: 1, collection: 'payload-mcp-api-keys' }],
  ])('sends %s to the login page', async (_, user) => {
    const { GuideView } = await import('@/plugins/help/components/GuideView')
    const { HelpPage } = await import('@/plugins/help/components/HelpPage')
    const props = {
      initPageResult: { req: { user, payload: { config: { routes: { admin: '/admin' } } } } },
    } as unknown as AdminViewServerProps

    const page = GuideView(props)
    expect(page.type).toBe(HelpPage)
    expect(() => HelpPage(page.props)).toThrow(
      expect.objectContaining({
        digest: expect.stringContaining('/admin/login?redirect=%2Fadmin%2Fhilfe%2Fki-leitfaden'),
      }),
    )
  })
})
