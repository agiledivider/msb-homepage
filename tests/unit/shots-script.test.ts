import { describe, expect, it } from 'vitest'
import { fileName, type Measured, parseCli, problemsOf } from '../../scripts/shots'

describe('parseCli', () => {
  it('takes phone and desktop width, light, and the local dev server by default', () => {
    expect(parseCli(['/events', '/blog/foo'])).toEqual({
      paths: ['/events', '/blog/foo'],
      widths: [375, 1280],
      themes: ['light'],
      as: undefined,
      base: 'http://localhost:3000',
      out: undefined,
    })
  })

  it('reads the options in any place', () => {
    expect(
      parseCli(['--width', '375,768', '/admin', '--as', 'editor', '--theme', 'light,dark', '--out', 'x']),
    ).toMatchObject({
      paths: ['/admin'],
      widths: [375, 768],
      themes: ['light', 'dark'],
      as: 'editor',
      out: 'x',
    })
  })

  it.each([
    [[], /usage/],
    [['events'], /not a path/],
    [['/', '--width', '375,abc'], /--width/],
    [['/', '--width', ''], /--width/],
    [['/', '--as', 'admin'], /--as/],
    [['/', '--theme', 'light,blue'], /--theme/],
    [['/', '--base', 'localhost'], /--base/],
    [['/', '--wdith', '375'], /--wdith/],
  ])('refuses %j', (argv, message) => {
    expect(() => parseCli(argv)).toThrow(message)
  })
})

describe('fileName', () => {
  it('is readable and never the same for two pages of one call', () => {
    expect(fileName(0, '/', 375, 'light')).toBe('1-start-375-light.png')
    expect(fileName(1, '/blog/foo?x=1', 1280, 'dark')).toBe('2-blog-foo-x-1-1280-dark.png')
    expect(fileName(2, '/admin', 375, 'light', 'editor')).toBe('3-admin-editor-375-light.png')
    expect(fileName(0, '/a/b', 375, 'light')).not.toBe(fileName(1, '/a-b', 375, 'light'))
  })
})

describe('problemsOf', () => {
  const aPage = (over: Partial<Measured> = {}): Measured => ({
    status: 200,
    pageWidth: 375,
    pageHeight: 2000,
    pendingImages: 0,
    ...over,
  })

  it('has nothing to say about a good page', () => {
    expect(problemsOf(aPage(), 375)).toEqual([])
  })

  it.each([
    [{ status: 404 }, 'HTTP 404'],
    [{ pageWidth: 380 }, 'scrolls sideways: 5px wider than the screen'],
    [{ pendingImages: 2 }, '2 image(s) still loading'],
  ])('reports %j', (over, problem) => {
    expect(problemsOf(aPage(over), 375)).toEqual([problem])
  })
})
