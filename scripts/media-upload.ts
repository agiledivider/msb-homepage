/**
 * media-upload — put a local image or PDF into the CMS media library.
 *
 *   pnpm media:upload <file> --to staging|live --alt "Was zu sehen ist" --people none|consent
 *                     [--ai generated|edited] [--max 1600]
 *
 * --to has no default: uploads are public right away, so the site is always named.
 *
 * Shrinks images to at most --max px on the long side (EXIF rotation applied,
 * metadata dropped), then calls the CMS's own `uploadMedia` MCP tool, so the
 * upload takes the same path as Claude's: same checks, same user, and content
 * reaches the server only through the CMS (D-011). PDFs go up unchanged.
 * Prints the media ID to use as a cover or image.
 *
 * Why a script: through the chat a file travels as base64 inside a tool call,
 * which is impractical beyond a few kilobytes. Since 2026-11-26.
 *
 * Needs in `.env`: the target's address (`https://<CMS address>/api/mcp`) in
 * MSB_MCP_URL (staging) or MSB_MCP_URL_LIVE (live), and MSB_CMS_TOKEN (an MCP
 * key from the CMS, docs/CLAUDE-MCP.md; valid on both sites, and the Claude Code
 * connectors read the same variable).
 */
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import sharp from 'sharp'
import { z } from 'zod'
import { PEOPLE_ANSWERS, type PeopleAnswer } from '../src/fields/peopleConsent'

const MAX_BYTES = 10 * 1024 * 1024 // the server's limit for one upload
const TIMEOUT_MS = 60_000

const AiLabel = z.enum(['none', 'generated', 'edited'])

const TARGETS = ['staging', 'live'] as const
export type Target = (typeof TARGETS)[number]

/** Which env variable holds each site's MCP address. */
const URL_VAR = { staging: 'MSB_MCP_URL', live: 'MSB_MCP_URL_LIVE' } as const satisfies Record<Target, string>

export type Connection = { url: string; token: string }

/** Address and key for the chosen site, or every problem at once. */
export function parseEnv(env: Record<string, string | undefined>, target: Target): Connection {
  const urlVar = URL_VAR[target]
  const res = z
    .object({
      url: z.string({ message: `${urlVar} is missing` }).url({
        message: `${urlVar} must be the ${target} CMS MCP address, https://<CMS address>/api/mcp`,
      }),
      token: z
        .string({ message: 'MSB_CMS_TOKEN is missing (an MCP key from the CMS)' })
        .min(1, { message: 'MSB_CMS_TOKEN is empty (an MCP key from the CMS)' }),
    })
    .safeParse({ url: env[urlVar], token: env.MSB_CMS_TOKEN })
  if (res.success) return res.data
  throw new Error(res.error.issues.map((i) => i.message).join('\n'))
}

export type Options = {
  file: string
  to: Target
  alt: string
  ai: z.infer<typeof AiLabel>
  people: PeopleAnswer | undefined
  max: number
}

export function parseCli(argv: string[]): Options {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      to: { type: 'string' },
      alt: { type: 'string' },
      ai: { type: 'string', default: 'none' },
      people: { type: 'string' },
      max: { type: 'string', default: '1600' },
    },
  })
  const problems: string[] = []
  const [file] = positionals
  if (!file || positionals.length > 1) problems.push('give exactly one file')
  const to = z.enum(TARGETS).safeParse(values.to)
  if (!to.success) problems.push('--to is required: staging or live')
  if (!values.alt?.trim()) problems.push('--alt is required: what the image shows, in German')
  const ai = AiLabel.safeParse(values.ai)
  if (!ai.success) problems.push('--ai must be generated or edited')
  const people = values.people === undefined ? undefined : z.enum(PEOPLE_ANSWERS).safeParse(values.people)
  if (people && !people.success) problems.push('--people must be none or consent')
  const max = Number(values.max)
  if (!Number.isInteger(max) || max < 200) problems.push('--max must be a whole number of pixels, at least 200')
  if (problems.length || !file || !to.success) throw new Error(problems.join('\n'))
  return {
    file,
    to: to.data,
    alt: (values.alt ?? '').trim(),
    ai: ai.success ? ai.data : 'none',
    people: people?.success ? people.data : undefined,
    max,
  }
}

export type Prepared = { data: Buffer; filename: string }

/** Images: fit within `max` px, JPEG (WebP when the image has transparency). PDFs: unchanged. */
export async function prepareFile(bytes: Buffer, name: string, max: number): Promise<Prepared> {
  const base = path.parse(name).name
  if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') return { data: bytes, filename: `${base}.pdf` }
  const img = sharp(bytes).rotate().resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true })
  const { hasAlpha } = await sharp(bytes).metadata()
  return hasAlpha
    ? { data: await img.webp({ quality: 85 }).toBuffer(), filename: `${base}.webp` }
    : { data: await img.jpeg({ quality: 82, mozjpeg: true }).toBuffer(), filename: `${base}.jpg` }
}

const RpcResponse = z.object({
  result: z
    .object({
      content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
      isError: z.boolean().optional(),
    })
    .optional(),
  error: z.object({ message: z.string() }).optional(),
})

/** The JSON-RPC message from a plain JSON or a server-sent-events body. */
function parseRpcBody(body: string): z.infer<typeof RpcResponse> {
  const json = body.trimStart().startsWith('{')
    ? body
    : body
        .split('\n')
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .at(-1)
  if (!json) throw new Error('the CMS sent an empty answer')
  return RpcResponse.parse(JSON.parse(json))
}

export type Upload = { mediaId: number; message: string }

/** Calls the CMS's uploadMedia tool over MCP (streamable HTTP). */
export async function uploadViaMcp(
  cms: Connection,
  file: Prepared,
  meta: { alt: string; ai: Options['ai']; people?: Options['people'] },
  fetchFn: typeof fetch = fetch,
): Promise<Upload> {
  const headers: Record<string, string> = {
    authorization: `Bearer ${cms.token}`,
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
  }
  const rpc = async (id: number, method: string, params: unknown) => {
    const res = await fetchFn(cms.url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) throw new Error(`CMS answered ${res.status} to ${method}`)
    return { session: res.headers.get('mcp-session-id'), msg: parseRpcBody(await res.text()) }
  }

  const init = await rpc(1, 'initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'msb-media-upload', version: '1' },
  })
  if (init.session) headers['mcp-session-id'] = init.session

  const { msg } = await rpc(2, 'tools/call', {
    name: 'uploadMedia',
    arguments: {
      data: file.data.toString('base64'),
      filename: file.filename,
      alt: meta.alt,
      aiLabel: meta.ai,
      people: meta.people,
    },
  })
  if (msg.error) throw new Error(`CMS refused the upload: ${msg.error.message}`)
  const text = (msg.result?.content ?? []).map((c) => c.text ?? '').join('\n')
  if (msg.result?.isError) throw new Error(`CMS refused the upload: ${text}`)
  const id = /Uploaded media (\d+)/.exec(text)?.[1]
  if (!id) throw new Error(`unexpected answer from the CMS: ${text}`)
  return { mediaId: Number(id), message: text }
}

async function main() {
  try {
    process.loadEnvFile('.env')
  } catch {
    // no .env: the environment may already carry the values
  }
  const opts = parseCli(process.argv.slice(2))
  const cms = parseEnv(process.env, opts.to)
  const prepared = await prepareFile(await readFile(opts.file), opts.file, opts.max)
  if (prepared.data.length > MAX_BYTES) {
    throw new Error(
      `${prepared.filename} is ${(prepared.data.length / 1e6).toFixed(1)} MB after resizing; the CMS takes 10 MB`,
    )
  }
  const { mediaId } = await uploadViaMcp(cms, prepared, opts)
  console.log(
    `${opts.to} (${new URL(cms.url).host}) media ${mediaId}: ${prepared.filename} (${Math.round(prepared.data.length / 1024)} KB)`,
  )
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
