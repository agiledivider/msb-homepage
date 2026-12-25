#!/usr/bin/env node
// Uploads a local image or PDF to the MakerSpace Bonn CMS through its MCP tool
// `uploadMedia`, with the editor's own key. Part of the Claude Code skill
// msb-cms-bilder; needs Node 20+ and no packages.
//
//   node upload.mjs <file> --alt "Was zu sehen ist" --people none|consent
//                   [--ai generated|edited] [--server msb-cms]
//
// Address and key come from the connection in Claude Code (~/.claude.json), or
// from MSB_CMS_URL and MSB_CMS_KEY. The key is never printed.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

const MAX_BYTES = 10 * 1024 * 1024 // the server's limit
const MAX_PX = 1600
const TIMEOUT_MS = 60_000

/** @param {string[]} argv */
export function parseCli(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      alt: { type: 'string' },
      people: { type: 'string' },
      ai: { type: 'string', default: 'none' },
      server: { type: 'string', default: 'msb-cms' },
    },
  })
  const problems = []
  if (positionals.length !== 1) problems.push('Bitte genau eine Datei angeben.')
  if (!values.alt?.trim()) problems.push('--alt fehlt: Was ist auf dem Bild zu sehen?')
  const isPdf = /\.pdf$/i.test(positionals[0] ?? '')
  if (values.people === undefined ? !isPdf : !['none', 'consent'].includes(values.people))
    problems.push('--people fehlt: none (niemand erkennbar) oder consent (alle haben zugestimmt).')
  if (!['none', 'generated', 'edited'].includes(values.ai)) problems.push('--ai muss generated oder edited sein.')
  if (problems.length) throw new Error(problems.join('\n'))
  return {
    file: positionals[0],
    alt: (values.alt ?? '').trim(),
    people: values.people,
    ai: values.ai,
    server: values.server,
  }
}

/**
 * The CMS connection as Claude Code stores it: for this folder or one above it,
 * for the user, or else for any other folder if there is only one address.
 * @param {any} config parsed ~/.claude.json
 * @param {{ server: string, cwd: string, env: Record<string, string | undefined> }} opts
 */
export function findConnection(config, { server, cwd, env }) {
  if (env.MSB_CMS_URL && env.MSB_CMS_KEY) return checked(env.MSB_CMS_URL, env.MSB_CMS_KEY)

  const projects = config?.projects ?? {}
  const entries = []
  for (let dir = cwd; ; dir = path.dirname(dir)) {
    entries.push(projects[dir]?.mcpServers?.[server])
    if (dir === path.dirname(dir)) break
  }
  entries.push(config?.mcpServers?.[server])
  let entry = entries.find(Boolean)
  if (!entry) {
    const others = Object.values(projects)
      .map((p) => p?.mcpServers?.[server])
      .filter(Boolean)
    if (new Set(others.map((e) => e.url)).size > 1)
      throw new Error(`Mehrere CMS-Verbindungen namens "${server}". Bitte im passenden Ordner starten.`)
    entry = others[0]
  }
  if (!entry)
    throw new Error(
      `Keine CMS-Verbindung namens "${server}" in Claude Code gefunden. Die Anleitung steht im CMS unter Hilfe.`,
    )

  const fill = (text) => String(text ?? '').replace(/\$\{(\w+)\}/g, (_, name) => env[name] ?? '')
  const header = Object.entries(entry.headers ?? {}).find(([name]) => name.toLowerCase() === 'authorization')?.[1]
  return checked(fill(entry.url), fill(header).replace(/^Bearer\s+/i, ''))
}

function checked(url, key) {
  if (!URL.canParse(url)) throw new Error('Die CMS-Verbindung hat keine gültige Adresse.')
  const { protocol, hostname } = new URL(url)
  if (protocol !== 'https:' && hostname !== 'localhost') throw new Error('Die CMS-Adresse muss mit https beginnen.')
  if (!key) throw new Error('Die CMS-Verbindung hat keinen Schlüssel. Bitte neu einrichten (CMS → Hilfe).')
  return { url, key }
}

/** What the bytes say, whatever the file is called. @param {Buffer} bytes */
export function sniff(bytes) {
  const ascii = (from, to) => bytes.subarray(from, to).toString('latin1')
  if (ascii(0, 5) === '%PDF-') return 'pdf'
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg'
  if (ascii(1, 4) === 'PNG') return 'png'
  if (ascii(0, 3) === 'GIF') return 'gif'
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  if (ascii(4, 8) === 'ftyp' && /hei|hev|mif1|msf1/.test(ascii(8, 32))) return 'heic'
  return null
}

const run = (command, args) => {
  try {
    return execFileSync(command, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: TIMEOUT_MS })
  } catch {
    return null // not installed, or it can't read this image
  }
}

/** Shrinks photos to 1600 px where the computer can (macOS: sips, elsewhere: ImageMagick). @param {string} file */
export function prepareFile(file) {
  const bytes = readFileSync(file)
  const type = sniff(bytes)
  if (!type) throw new Error('Nur JPEG, PNG, GIF, WebP, HEIC und PDF gehen.')
  const name = path.parse(file).name
  if (type === 'jpg' || type === 'png' || type === 'heic') {
    const ext = type === 'png' ? 'png' : 'jpg'
    const dir = mkdtempSync(path.join(tmpdir(), 'msb-cms-'))
    const out = path.join(dir, `bild.${ext}`)
    try {
      if (shrink(file, out, ext)) {
        const small = readFileSync(out)
        if (type === 'heic' || small.length < bytes.length) return checkedSize(small, `${name}.${ext}`)
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
    if (type === 'heic') throw new Error('Dieses HEIC-Foto lässt sich hier nicht umwandeln. Bitte als JPEG speichern.')
  }
  return checkedSize(bytes, `${name}.${type}`)
}

function shrink(file, out, ext) {
  if (process.platform === 'darwin') {
    const sizes = [...(run('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file]) ?? '').matchAll(/pixel\w+: (\d+)/g)]
    // sips would also enlarge a small image
    const px = Math.min(MAX_PX, Math.max(0, ...sizes.map((m) => Number(m[1]))))
    const format = ext === 'png' ? ['-s', 'format', 'png'] : ['-s', 'format', 'jpeg', '-s', 'formatOptions', '82']
    if (px > 0 && run('sips', [...format, '-Z', String(px), file, '--out', out]) !== null) return true
  }
  return run('magick', [file, '-auto-orient', '-resize', `${MAX_PX}x${MAX_PX}>`, '-quality', '82', out]) !== null
}

function checkedSize(data, filename) {
  if (data.length > MAX_BYTES)
    throw new Error(`${filename} ist mit ${(data.length / 1e6).toFixed(1)} MB zu groß, höchstens 10 MB gehen.`)
  return { data, filename }
}

/** Calls the CMS's uploadMedia tool and returns the new media ID. */
export async function upload(connection, file, { alt, people, ai }, fetchFn = fetch) {
  const headers = {
    authorization: `Bearer ${connection.key}`,
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  }
  const rpc = async (id, method, params) => {
    const res = await fetchFn(connection.url, {
      method: 'POST',
      headers,
      redirect: 'error', // never hand the key to another address
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (res.status === 401)
      throw new Error('Das CMS kennt den Schlüssel nicht oder er ist abgelaufen (CMS → KI-Zugänge).')
    if (!res.ok) throw new Error(`Das CMS antwortet mit Fehler ${res.status}.`)
    const session = res.headers.get('mcp-session-id')
    if (session) headers['mcp-session-id'] = session
    const body = await res.text()
    // plain JSON, or the last message of an event stream
    const json = body.trimStart().startsWith('{')
      ? body
      : body
          .match(/^data:.*$/gm)
          ?.at(-1)
          ?.slice(5)
    if (!json) throw new Error('Das CMS hat leer geantwortet.')
    return JSON.parse(json)
  }
  await rpc(1, 'initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'msb-cms-bilder', version: '1' },
  })
  const answer = await rpc(2, 'tools/call', {
    name: 'uploadMedia',
    arguments: { data: file.data.toString('base64'), filename: file.filename, alt, people, aiLabel: ai },
  })
  const text = (answer.result?.content ?? []).map((c) => c.text ?? '').join('\n')
  const id = /Uploaded media (\d+)/.exec(text)?.[1]
  if (answer.error || answer.result?.isError || !id)
    throw new Error(`Das CMS hat die Datei abgelehnt: ${answer.error?.message ?? text}`)
  return Number(id)
}

async function main() {
  const options = parseCli(process.argv.slice(2))
  let config = {}
  try {
    const dir = process.env.CLAUDE_CONFIG_DIR ?? homedir()
    config = JSON.parse(readFileSync(path.join(dir, '.claude.json'), 'utf8'))
  } catch {
    // no Claude Code settings: MSB_CMS_URL and MSB_CMS_KEY may still be set
  }
  const connection = findConnection(config, { server: options.server, cwd: process.cwd(), env: process.env })
  const file = prepareFile(options.file)
  const id = await upload(connection, file, options)
  const kb = Math.round(file.data.length / 1024)
  console.log(`Hochgeladen: Medien-ID ${id} (${file.filename}, ${kb} KB) auf ${new URL(connection.url).host}`)
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
}
