/**
 * The picture upload script the AI guide points to (public/skill, once installed as a skill): it
 * finds the CMS connection, never leaks the key and calls uploadMedia with
 * arguments the server really knows.
 */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { makeUploadMediaTool } from '@/plugins/mcp/uploadMedia'
import { findConnection, parseCli, prepareFile, sniff, upload } from '../../public/skill/msb-cms-bilder/upload.mjs'
import { elementAt } from '../helpers/elementAt'

const aServer = (url: string, key = 'test-key') => ({ type: 'http', url, headers: { Authorization: `Bearer ${key}` } })
const HERE = { server: 'msb-cms', cwd: '/home/erika/projekt/unter', env: {} }

describe('finding the CMS connection', () => {
  it('prefers the folder (or one above), then the user, then the only other folder', () => {
    const local = { '/home/erika/projekt': { mcpServers: { 'msb-cms': aServer('https://a.test/api/mcp') } } }
    const user = { 'msb-cms': aServer('https://b.test/api/mcp') }
    const other = { '/home/erika/x': { mcpServers: { 'msb-cms': aServer('https://c.test/api/mcp') } } }
    expect(findConnection({ projects: local, mcpServers: user }, HERE)).toEqual({
      url: 'https://a.test/api/mcp',
      key: 'test-key',
    })
    expect(findConnection({ projects: other, mcpServers: user }, HERE).url).toBe('https://b.test/api/mcp')
    expect(findConnection({ projects: other }, HERE).url).toBe('https://c.test/api/mcp')
  })

  it('refuses to guess between two addresses, and says when there is none', () => {
    const projects = {
      '/x': { mcpServers: { 'msb-cms': aServer('https://a.test/api/mcp') } },
      '/y': { mcpServers: { 'msb-cms': aServer('https://b.test/api/mcp') } },
    }
    expect(() => findConnection({ projects }, HERE)).toThrow('Mehrere')
    expect(() => findConnection({}, HERE)).toThrow('Keine CMS-Verbindung')
  })

  it('sends the key over https only, and names no key in its errors', () => {
    const config = { mcpServers: { 'msb-cms': aServer('http://cms.test/api/mcp', 'geheim-123') } }
    expect(() => findConnection(config, HERE)).toThrow('https')
    expect(() => findConnection(config, HERE)).not.toThrow('geheim-123')
  })
})

describe('command line', () => {
  it('needs the alt text and an answer about people for images', () => {
    expect(() => parseCli(['foto.jpg'])).toThrow(/--alt[\s\S]*--people/)
    expect(parseCli(['foto.jpg', '--alt', ' Lampe ', '--people', 'none'])).toMatchObject({ alt: 'Lampe', ai: 'none' })
    expect(parseCli(['satzung.pdf', '--alt', 'Satzung']).people).toBeUndefined()
  })
})

describe('preparing the file', () => {
  const write = (name: string, data: Buffer) => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), 'skill-')), name)
    writeFileSync(file, data)
    return file
  }

  it('goes by the content, not the name', async () => {
    const png = await sharp({ create: { width: 20, height: 10, channels: 3, background: 'red' } })
      .png()
      .toBuffer()
    expect(sniff(png)).toBe('png')
    expect(prepareFile(write('foto.jpg', png)).filename).toBe('foto.png')
    expect(() => prepareFile(write('foto.jpg', Buffer.from('kein Bild')))).toThrow('Nur JPEG')
  })

  it('never enlarges a small photo', async () => {
    const jpg = await sharp({ create: { width: 300, height: 200, channels: 3, background: 'red' } })
      .jpeg()
      .toBuffer()
    const { width } = await sharp(prepareFile(write('klein.jpg', jpg)).data).metadata()
    expect(width).toBe(300)
  })
})

describe('uploading', () => {
  const FILE = { data: Buffer.from('x'), filename: 'lampe.jpg' }
  const META = { alt: 'Lampe', people: 'none', ai: 'generated' }
  const CMS = { url: 'https://cms.test/api/mcp', key: 'test-key' }
  const aCms = (text: string, isError = false) => {
    const calls: { params: { name?: string; arguments?: Record<string, unknown> } }[] = []
    const fetchFn = (async (_url: string, init: RequestInit) => {
      calls.push(JSON.parse(String(init.body)))
      const json = JSON.stringify({ jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text }], isError } })
      return new Response(`event: message\ndata: ${json}\n\n`)
    }) as typeof fetch
    return { calls, fetchFn }
  }

  it('calls uploadMedia with arguments the server knows and returns the ID', async () => {
    const cms = aCms('Uploaded media 12 (lampe.jpg)')
    expect(await upload(CMS, FILE, META, cms.fetchFn)).toBe(12)
    const { name, arguments: args = {} } = elementAt(cms.calls, 1).params
    const tool = makeUploadMediaTool()
    expect(name).toBe(tool.name)
    expect(Object.keys(tool.parameters)).toEqual(expect.arrayContaining(Object.keys(args)))
    expect(args).toMatchObject({ alt: 'Lampe', people: 'none', aiLabel: 'generated' })
  })

  it('passes on why the CMS refused', async () => {
    await expect(upload(CMS, FILE, META, aCms('people is required', true).fetchFn)).rejects.toThrow(
      'people is required',
    )
  })
})

it('ships in the app image although Markdown is ignored there', () => {
  expect(existsSync('public/skill/msb-cms-bilder/SKILL.md')).toBe(true)
  const ignore = readFileSync('.dockerignore', 'utf8')
  expect(ignore.indexOf('!public/skill/**/*.md')).toBeGreaterThan(ignore.indexOf('**/*.md'))
})
