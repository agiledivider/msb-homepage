/**
 * shots — screenshot any page of the running dev server in headless Chrome,
 * the whole page, on a phone (375 px) and a desktop (1280 px).
 *
 *   pnpm shots /events /blog/foo
 *   pnpm shots /admin --as editor         # logged in to the CMS (or: reviewer)
 *   pnpm shots /events --theme light,dark # default: light, whatever the Mac is set to
 *   pnpm shots / --width 375,768 --base http://localhost:3001 --out /tmp/x
 *
 * Exit 1 when a page answers with an HTTP error, doesn't load, or scrolls
 * sideways. For the hero on every phone size use `pnpm hero:shots`.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { type DevAccount, isDevAccount } from '../src/lib/devLogin'
import { type Cdp, launch, sleep } from './chrome'

const LOAD_TIMEOUT_MS = 60_000 // the dev server compiles a page on its first visit
const SETTLE_TIMEOUT_MS = 15_000
const QUIET_MS = 500
const MAX_PICTURE_PX = 16_384 // Chrome repeats the top of the page beyond this height
const USAGE =
  'usage: pnpm shots <path…> [--width 375,1280] [--theme light,dark] [--as editor|reviewer] [--base url] [--out dir]'

const THEMES = ['light', 'dark'] as const
export type Theme = (typeof THEMES)[number]
const isTheme = (v: string): v is Theme => (THEMES as readonly string[]).includes(v)

export type Options = {
  paths: string[]
  widths: number[]
  themes: Theme[]
  as?: DevAccount
  base: string
  out?: string
}

export function parseCli(argv: string[]): Options {
  const { values, positionals: paths } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      width: { type: 'string', default: '375,1280' },
      theme: { type: 'string', default: 'light' },
      as: { type: 'string' },
      base: { type: 'string', default: 'http://localhost:3000' },
      out: { type: 'string' },
    },
  })
  if (paths.length === 0) throw new Error(USAGE)
  const notAPath = paths.find((p) => !p.startsWith('/'))
  if (notAPath) throw new Error(`"${notAPath}" is not a path like /events`)
  const widths = values.width.split(',').map(Number)
  if (!widths.every((w) => Number.isInteger(w) && w >= 200 && w <= 4000))
    throw new Error(`--width takes pixels from 200 to 4000, like 375,768 (got "${values.width}")`)
  const themes = values.theme.split(',')
  if (!themes.every(isTheme)) throw new Error(`--theme takes light, dark or light,dark (got "${values.theme}")`)
  if (values.as !== undefined && !isDevAccount(values.as))
    throw new Error(`--as takes editor or reviewer (got "${values.as}")`)
  if (!URL.canParse(values.base))
    throw new Error(`--base takes a URL like http://localhost:3000 (got "${values.base}")`)
  return { paths, widths, themes, as: values.as, base: values.base, out: values.out }
}

/** The number in front keeps the order of the call and keeps /a/b and /a-b apart. */
export function fileName(index: number, page: string, width: number, theme: Theme, as?: DevAccount): string {
  const name =
    page
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'start'
  return `${[index + 1, name.slice(0, 80), as, width, theme].filter(Boolean).join('-')}.png`
}

export type Measured = { status: number; pageWidth: number; pageHeight: number; pendingImages: number }

export function problemsOf(m: Measured, width: number): string[] {
  const problems: string[] = []
  if (m.status >= 400) problems.push(`HTTP ${m.status}`)
  if (m.pageWidth > width) problems.push(`scrolls sideways: ${m.pageWidth - width}px wider than the screen`)
  if (m.pendingImages > 0) problems.push(`${m.pendingImages} image(s) still loading`)
  return problems
}

/** Logs in through the dev server's one-click login (no password needed) and hands Chrome the cookie. */
async function login(cdp: Cdp, base: string, who: DevAccount) {
  const res = await fetch(new URL('/api/dev/login-as', base), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ who }),
    signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
  })
  const cookie = /^([^=]+)=([^;]+)/.exec(res.headers.getSetCookie()[0] ?? '')
  if (!res.ok || !cookie)
    throw new Error(`login as ${who} failed: HTTP ${res.status} ${(await res.text()).slice(0, 200)}`)
  await cdp.send('Network.setCookie', { name: cookie[1], value: cookie[2], url: base, httpOnly: true })
}

/**
 * Runs in the page. Lazy images are told to load now: scrolling down to them
 * would change the page (the event list grows on scroll). Returns how long the
 * page has been unchanged and what is still on its way. Changed attributes don't
 * count: the hero redraws its progress bar on every frame.
 */
const PAGE_STATE = `(() => {
  if (!window.__shots) {
    window.__shots = { changed: performance.now() };
    new MutationObserver(() => { window.__shots.changed = performance.now() })
      .observe(document, { subtree: true, childList: true, characterData: true });
  }
  const images = [...document.images];
  for (const img of images) if (img.loading === 'lazy') img.loading = 'eager';
  return {
    quietMs: performance.now() - window.__shots.changed,
    pendingImages: images.filter((img) => !img.complete).length,
    ready: document.fonts.status === 'loaded'
      // Wait for short effects only (fade-ins). Long ones, like the hero's progress bar, are the page's normal state.
      && !document.getAnimations().some((a) => a.playState === 'running' && a.effect?.getComputedTiming().endTime <= 2000),
  };
})()`

const MEASURE = `(() => {
  document.querySelectorAll('nextjs-portal').forEach((badge) => badge.remove());
  const { documentElement: html, body } = document;
  return {
    status: performance.getEntriesByType('navigation')[0].responseStatus,
    pageWidth: Math.max(html.scrollWidth, body.scrollWidth),
    pageHeight: Math.max(html.scrollHeight, body.scrollHeight),
    path: location.pathname + location.search,
  };
})()`

/** Waits until nothing moves or loads any more; after SETTLE_TIMEOUT_MS it takes the page as it is. */
async function settle(cdp: Cdp, openRequests: Set<string>): Promise<number> {
  const until = Date.now() + SETTLE_TIMEOUT_MS
  while (true) {
    const s = await cdp.evaluate<{ quietMs: number; pendingImages: number; ready: boolean }>(PAGE_STATE)
    const settled = s.ready && s.quietMs >= QUIET_MS && s.pendingImages === 0 && openRequests.size === 0
    if (settled || Date.now() > until) return s.pendingImages
    await sleep(100)
  }
}

/** Page requests that are still running, kept up to date by Chrome's network events. */
async function trackRequests(cdp: Cdp): Promise<Set<string>> {
  const open = new Set<string>()
  cdp.onEvent((method, params) => {
    const { requestId } = params as { requestId: string }
    if (method === 'Network.requestWillBeSent') open.add(requestId)
    if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') open.delete(requestId)
  })
  await cdp.send('Network.enable')
  return open
}

async function shoot(cdp: Cdp, openRequests: Set<string>, url: string, width: number, theme: Theme, file: string) {
  const touch = width < 1024
  const pixelRatio = touch ? 2 : 1
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: touch ? 812 : 800,
    deviceScaleFactor: pixelRatio,
    mobile: touch,
  })
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: touch })
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: theme }] })
  openRequests.clear()
  const loaded = cdp.waitFor('Page.loadEventFired', LOAD_TIMEOUT_MS)
  loaded.catch(() => {}) // when navigate fails first, nobody waits for this any more
  const { errorText } = await cdp.send<{ errorText?: string }>('Page.navigate', { url })
  if (errorText) throw new Error(`did not load: ${errorText}`)
  await loaded
  const pendingImages = await settle(cdp, openRequests)
  const page = await cdp.evaluate<Omit<Measured, 'pendingImages'> & { path: string }>(MEASURE)
  // The window keeps its size and Chrome draws past its edge. Making the window as
  // tall as the page instead would stretch everything sized in vh.
  const scale = Math.min(1, MAX_PICTURE_PX / (page.pageHeight * pixelRatio)) // a very long page comes out smaller
  const { data } = await cdp.send<{ data: string }>('Page.captureScreenshot', {
    format: 'png',
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width, height: page.pageHeight, scale },
  })
  writeFileSync(file, Buffer.from(data, 'base64'))
  return { path: page.path, problems: problemsOf({ ...page, pendingImages }, width) }
}

async function main() {
  const { paths, widths, themes, as, base, out } = parseCli(process.argv.slice(2))
  await fetch(base, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) }).catch(() => {
    throw new Error(`no answer from ${base}. Is the dev server running? (pnpm dev:status, pnpm dev:start)`)
  })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
  const outDir = path.resolve(out ?? path.join(tmpdir(), 'msb-shots', stamp))
  mkdirSync(outDir, { recursive: true })

  const cdp = await launch()
  // On Ctrl-C the browser profile goes too: it holds the login.
  let interrupted = false
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => {
      interrupted = true
      process.exitCode = 130
      void cdp.close().then(() => process.exit())
    })
  try {
    const openRequests = await trackRequests(cdp)
    if (as) await login(cdp, base, as)
    for (const [i, page] of paths.entries()) {
      for (const [width, theme] of widths.flatMap((w) => themes.map((t) => [w, t] as const))) {
        const file = path.join(outDir, fileName(i, page, width, theme, as))
        try {
          const shot = await shoot(cdp, openRequests, new URL(page, base).toString(), width, theme, file)
          const movedTo = shot.path === page ? '' : ` (now at ${shot.path})`
          if (shot.problems.length) process.exitCode = 1
          console.log(`${shot.problems.length ? 'FAILED' : 'ok    '} ${page}${movedTo} at ${width}px ${theme}  ${file}`)
          for (const problem of shot.problems) console.log(`       ${problem}`)
        } catch (err) {
          if (interrupted) return
          process.exitCode = 1
          console.log(`FAILED ${page} at ${width}px ${theme}  ${err instanceof Error ? err.message : err}`)
        }
      }
    }
  } finally {
    await cdp.close()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err)
    process.exit(1)
  })
}
