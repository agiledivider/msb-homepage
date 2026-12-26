/**
 * publisher-server.ts — the publish worker.
 *
 * Runs in its own container so a build never competes with the live Payload
 * admin (and never rewrites the `.next` that container is serving from). It:
 *
 *   1. copies the SQLite file out of the shared volume (a build must not read a
 *      database that is being written to, and a read-only WAL mount breaks
 *      SQLite outright),
 *   2. runs the snapshot pipeline from `publish-static.ts`,
 *   3. assembles + pushes the nginx image with `crane` — no Docker daemon, so
 *      this container never needs the host socket.
 *
 * Endpoints (internal network only; Payload proxies to them after checking RBAC):
 *   POST /publish   { reason }   → queue a run (single-flight, debounced)
 *   GET  /status                 → current state + last result, for the admin UI
 *
 * Auth: `X-Publish-Token` must match PUBLISH_TOKEN.
 */
import { execFile } from 'node:child_process'
import { createHash, timingSafeEqual } from 'node:crypto'
import { constants as fsConstants } from 'node:fs'
import { access, chmod, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import path from 'node:path'
import { promisify } from 'node:util'
import { textBefore } from '../src/lib/textBefore'
import { publishStatic } from './publish-static.js'

const execFileAsync = promisify(execFile)

const ROOT = process.cwd()
const PORT = Number(process.env.PUBLISHER_PORT || 8080)
const TOKEN = process.env.PUBLISH_TOKEN || ''
if (!TOKEN) {
  console.error('PUBLISH_TOKEN is not set; refusing to start without auth')
  process.exit(1)
}

/** Constant-time token check; hashing first makes the lengths equal. */
function tokenMatches(given: string | string[] | undefined): boolean {
  if (typeof given !== 'string') return false
  const h = (s: string) => createHash('sha256').update(s).digest()
  return timingSafeEqual(h(given), h(TOKEN))
}

/** A publish request body is `{ reason, debounce }`: anything bigger is refused. */
const MAX_BODY_BYTES = 4096
/** SQLite file in the shared volume, written by the Payload container. */
const SOURCE_DB = process.env.SOURCE_DATABASE_FILE || '/data/msb.db'
/** Where the build reads from — a private copy, so edits mid-build can't tear it. */
const BUILD_DB = process.env.BUILD_DATABASE_FILE || '/tmp/publish.db'

/**
 * Snapshot the live DB into a private, writable copy for the build. The source
 * lives on a volume shared with (and owned by) the Payload container; this runs
 * in a separate container, so the copy is where cross-container permissions bite.
 *
 *  - Remove any stale target first: `copyFile` opens the dest with O_TRUNC, so a
 *    leftover `/tmp/publish.db` owned by a different uid (e.g. from a run under a
 *    different user) makes the overwrite fail EACCES. `/tmp` survives restarts.
 *  - Attribute failures to source-read vs target-write, instead of the opaque
 *    "copyfile a -> b" — the two need different fixes (DB file perms vs. /tmp).
 *  - chmod the copy writable: libsql opens it read-write to replay the WAL.
 *
 * The -wal/-shm sidecars must come along: in WAL mode the newest commits live in
 * the write-ahead log, so copying only the .db silently publishes stale content.
 */
const snapshotDb = async (): Promise<void> => {
  for (const suffix of ['', '-wal', '-shm']) {
    const src = `${SOURCE_DB}${suffix}`
    const dest = `${BUILD_DB}${suffix}`
    await rm(dest, { force: true }).catch((err) => {
      throw new Error(`could not remove stale snapshot ${dest}: ${(err as Error).message}`)
    })
    try {
      await copyFile(src, dest)
    } catch (err) {
      // The sidecars are absent unless the DB is in WAL mode with pending commits.
      if (suffix !== '' && (err as NodeJS.ErrnoException).code === 'ENOENT') continue
      const code = (err as NodeJS.ErrnoException).code
      // Read-test the source directly (not just stat): a 0600 DB owned by another
      // uid is statable but not readable, and that's exactly the case to name.
      const readable = await access(src, fsConstants.R_OK).then(
        () => true,
        () => false,
      )
      const side = readable ? `writing target ${dest}` : `reading source ${src}`
      throw new Error(
        `DB snapshot failed ${side} (${code}). ` +
          `The publisher must be able to read the Payload-owned DB and write ${BUILD_DB}. ` +
          `Original: ${(err as Error).message}`,
      )
    }
    // libsql opens the copy read-write (WAL replay/checkpoint); ensure it can.
    await chmod(dest, 0o644).catch(() => {
      // best-effort: if we couldn't chmod it we usually still own it
    })
  }
}
const IMAGE = process.env.STATIC_IMAGE || 'ghcr.io/agiledivider/msb-demo'
const TAG = process.env.TAG || 'latest'
const PLATFORM = process.env.PLATFORM || 'linux/amd64'
const BASE_IMAGE =
  process.env.BASE_IMAGE ||
  'nginx:1.30.9-alpine@sha256:83cc137be6094da4a311e2882a048eb15d463ff06250f4c05dd611d27468bdce'
/** Push to the registry. Off for local end-to-end runs so a test can't ship. */
const PUSH_IMAGE = process.env.PUSH_IMAGE !== 'false'

/**
 * Optional post-push deploy: SSH to the web host and trigger a redeploy of the
 * freshly pushed static image. The far side runs a fixed script pinned as an SSH
 * forced command (see DEPLOY.md), so this key can do exactly one thing — no
 * shell, no arguments. We connect and run nothing; the forced command does the
 * `docker compose pull && up -d`.
 *
 *   DEPLOY_SSH_HOST         user@web-host (unset → deploy step skipped)
 *   DEPLOY_SSH_KEY          path to the private key mounted into this container
 *   DEPLOY_SSH_PORT         optional, default 22
 *   DEPLOY_SSH_KNOWN_HOSTS  optional known_hosts to pin the host key; without it
 *                           we trust-on-first-use (accept-new)
 */
const DEPLOY_HOST = process.env.DEPLOY_SSH_HOST || ''
const DEPLOY_KEY = process.env.DEPLOY_SSH_KEY || '/deploy/id_ed25519'
const DEPLOY_PORT = process.env.DEPLOY_SSH_PORT || '22'
const DEPLOY_KNOWN_HOSTS = process.env.DEPLOY_SSH_KNOWN_HOSTS || ''
/** Only deploy an image we actually pushed, and only when a target is configured. */
const DEPLOY_ENABLED = PUSH_IMAGE && DEPLOY_HOST !== ''
/** Optional: serve the result from a local nginx via these shared volumes. */
const SITE_HTML_DIR = process.env.SITE_HTML_DIR || ''
const SITE_CONF_DIR = process.env.SITE_CONF_DIR || ''
/** Quiet period before an auto-triggered publish runs, so a burst of edits = one build. */
const DEBOUNCE_MS = Number(process.env.PUBLISH_DEBOUNCE_MS || 5 * 60_000)
/** Nightly run, Berlin local time (the container's TZ). */
const NIGHTLY_HOUR = Number(process.env.PUBLISH_NIGHTLY_HOUR ?? 3)
/**
 * Persisted, not /tmp: the last result survives a container update, so the
 * "last published" line and the ETA baseline don't reset every time the image
 * is rebuilt.
 */
const STATE_FILE = process.env.PUBLISH_STATE_FILE || '/state/publish-state.json'

/**
 * The full pipeline, in order. The publisher owns this list (not
 * publish-static.ts) because it brackets the snapshot with its own steps —
 * the database copy before, the sync and registry push after. Labels are German
 * to match the admin UI.
 */
/**
 * `weight` is roughly the share of wall-clock each stage takes (measured on a
 * real run). Equal weighting made the progress bar sit at 10% for the ~45s Next
 * build and then leap forward — which reads as a hang. The build and the image
 * ladder genuinely dominate, so the bar should reflect that.
 */
const STAGES: Array<{ key: string; label: string; weight: number }> = [
  { key: 'db', label: 'Datenbank-Schnappschuss', weight: 1 },
  { key: 'build', label: 'Next.js-Build', weight: 30 },
  { key: 'server', label: 'Server starten', weight: 2 },
  { key: 'crawl', label: 'Seiten erfassen', weight: 25 },
  { key: 'assets', label: 'Assets kopieren', weight: 3 },
  { key: 'images', label: 'Bilder konvertieren', weight: 30 },
  { key: 'seo', label: 'Sitemap & robots.txt', weight: 1 },
  { key: 'configs', label: 'Host-Konfiguration', weight: 1 },
  { key: 'sync', label: 'Website aktualisieren', weight: 4 },
  { key: 'push', label: 'Image hochladen', weight: 3 },
  { key: 'deploy', label: 'Website ausrollen', weight: 3 },
]
/**
 * Stages that will actually run. Skipping the registry push (and the SSH deploy)
 * when disabled matters for more than the label: leaving their weight in the
 * denominator caps the progress bar below 100%, so a finished publish never
 * looks finished.
 */
const activeStages = () =>
  STAGES.filter((s) => (s.key === 'push' ? PUSH_IMAGE : s.key === 'deploy' ? DEPLOY_ENABLED : true))

type Progress = {
  stage: string
  label: string
  step: number
  steps: number
  current?: number
  total?: number
  /** Sub-step within the stage, e.g. which phase of the Next build. */
  detail?: string
  /** Weighted completion 0–1, computed here so the UI needn't know the weights. */
  fraction: number
}

type Phase = 'idle' | 'queued' | 'running'
type Result = {
  at: string
  ok: boolean
  reason: string
  routes?: number
  image?: string
  error?: string
  durationMs: number
}

const state: {
  phase: Phase
  startedAt?: string
  reason?: string
  /** A debounced auto-publish waiting to fire. */
  pending?: { reason: string; dueAt: string }
  /** What the running publish is doing right now. */
  progress?: Progress
  last?: Result
} = { phase: 'idle' }

/** Coalesces concurrent requests: while a run is in flight, another is queued at most once. */
let inFlight: Promise<void> | null = null
let pendingReason: string | null = null
let debounceTimer: NodeJS.Timeout | null = null

const log = (msg: string) => console.log(`[publisher] ${new Date().toISOString()} ${msg}`)

async function saveState() {
  await mkdir(path.dirname(STATE_FILE), { recursive: true }).catch(() => {})
  await writeFile(STATE_FILE, JSON.stringify(state)).catch(() => {})
}
async function loadState() {
  try {
    const prev = JSON.parse(await readFile(STATE_FILE, 'utf8'))
    if (prev?.last) state.last = prev.last
  } catch {
    // no previous state — fine
  }
}

/**
 * Point crane at credentials it can actually use.
 *
 * Mounting the host's ~/.docker is not enough on a Docker Desktop machine: it
 * stores tokens in the OS keychain via `credsStore`, leaving the config's
 * registry entry empty, so an in-container crane sees no credentials at all.
 * A token supplied through the environment is written to a private config the
 * container owns. The value is never logged.
 */
async function ensureRegistryAuth(): Promise<void> {
  // Always point at a config this container owns, even with no token: any
  // config.json inherited from the host declares `credsStore: "desktop"`, and
  // crane then tries to exec a credential helper that does not exist here —
  // failing even the anonymous pull of the nginx base image.
  const dir = '/tmp/registry-auth'
  await mkdir(dir, { recursive: true })
  process.env.DOCKER_CONFIG = dir

  const user = process.env.GHCR_USER
  const token = process.env.GHCR_TOKEN
  const registry = textBefore(IMAGE, '/')
  const auths = user && token ? { [registry]: { auth: Buffer.from(`${user}:${token}`).toString('base64') } } : {}
  await writeFile(path.join(dir, 'config.json'), JSON.stringify({ auths }), { mode: 0o600 })
}

/**
 * Assemble and push the image without a Docker daemon.
 *
 * The static image is just `nginx:alpine` + files, so there is nothing a real
 * Dockerfile build would add — and `crane` needs no privileges, where mounting
 * the host's docker.sock into a web-triggerable container would hand it root.
 */
async function pushImage(sha: string): Promise<string> {
  await ensureRegistryAuth()
  const layer = '/tmp/site-layer.tar'
  const stage = '/tmp/stage'

  // Lay the files out at the paths they must occupy inside the image.
  await execFileAsync('rm', ['-rf', stage])
  await mkdir(path.join(stage, 'usr/share/nginx/html'), { recursive: true })
  await mkdir(path.join(stage, 'etc/nginx/conf.d'), { recursive: true })
  await execFileAsync('cp', ['-a', `${path.join(ROOT, 'dist')}/.`, path.join(stage, 'usr/share/nginx/html')])
  await copyFile(path.join(ROOT, 'nginx.conf'), path.join(stage, 'etc/nginx/conf.d/default.conf'))
  await execFileAsync('tar', ['-C', stage, '-cf', layer, '.'])

  const tag = `${IMAGE}:${TAG}`
  await execFileAsync('crane', ['append', '--platform', PLATFORM, '-b', BASE_IMAGE, '-f', layer, '-t', tag], {
    maxBuffer: 32 * 1024 * 1024,
  })
  // Same digest, second name — cheap, and gives us a rollback tag.
  await execFileAsync('crane', ['tag', tag, sha])
  return `${tag}, ${IMAGE}:${sha}`
}

/**
 * Trigger the web host to pull + restart the freshly pushed static image, over
 * SSH. Security model (details in DEPLOY.md):
 *   - the key is restricted to a single forced command on the server, so we send
 *     NO remote command — the far side runs its own `docker compose pull && up -d`;
 *   - `BatchMode` refuses any interactive/password fallback (fail, don't hang);
 *   - host-key checking is on: pinned via DEPLOY_SSH_KNOWN_HOSTS, else accept-new.
 */
async function deployStatic(): Promise<string> {
  const args = [
    '-i',
    DEPLOY_KEY,
    '-p',
    DEPLOY_PORT,
    '-o',
    'BatchMode=yes',
    '-o',
    'ConnectTimeout=15',
    '-o',
    `StrictHostKeyChecking=${DEPLOY_KNOWN_HOSTS ? 'yes' : 'accept-new'}`,
    ...(DEPLOY_KNOWN_HOSTS ? ['-o', `UserKnownHostsFile=${DEPLOY_KNOWN_HOSTS}`] : []),
    DEPLOY_HOST,
  ]
  // 5 min: the far side pulls an image and recreates the container.
  const { stdout, stderr } = await execFileAsync('ssh', args, { timeout: 5 * 60_000, maxBuffer: 4 * 1024 * 1024 })
  const out = `${stdout}${stderr}`.trim()
  if (out) log(`deploy: ${out.split('\n').slice(-3).join(' | ')}`)
  return `deployed → ${DEPLOY_HOST}`
}

/**
 * Copy the snapshot into the volumes a co-located nginx serves.
 *
 * Deliberately a copy rather than mounting the volume at `dist/`: the pipeline
 * wipes `dist/` on every run, and unlinking a mount point fails with EBUSY.
 * Stale files are cleared first so deleted pages actually disappear.
 */
async function syncToLocalNginx(): Promise<string | null> {
  if (!SITE_HTML_DIR) return null
  const sh = (cmd: string) => execFileAsync('sh', ['-c', cmd])
  await sh(`rm -rf ${SITE_HTML_DIR}/* ${SITE_HTML_DIR}/.[!.]* 2>/dev/null; true`)
  await sh(`cp -a ${path.join(ROOT, 'dist')}/. ${SITE_HTML_DIR}/`)
  if (SITE_CONF_DIR) {
    await mkdir(SITE_CONF_DIR, { recursive: true })
    await copyFile(path.join(ROOT, 'nginx.conf'), path.join(SITE_CONF_DIR, 'default.conf'))
  }
  return SITE_HTML_DIR
}

async function runPublish(reason: string): Promise<Result> {
  const started = Date.now()
  state.phase = 'running'
  state.startedAt = new Date().toISOString()
  state.reason = reason
  state.progress = undefined
  await saveState()
  log(`publish started (${reason})`)

  /** Record the current stage so /status (and the admin widget) can show it. */
  const setStage = (stage: string, current?: number, total?: number, detail?: string) => {
    const stages = activeStages()
    const i = stages.findIndex((s) => s.key === stage)
    const active = stages[i]
    if (!active) return // unknown stage — leave the last known progress alone
    const totalWeight = stages.reduce((n, s) => n + s.weight, 0)
    const before = stages.slice(0, i).reduce((n, s) => n + s.weight, 0)
    const within = total ? Math.min(1, (current ?? 0) / total) : 0
    state.progress = {
      stage,
      label: active.label,
      step: i + 1,
      steps: stages.length,
      current,
      total,
      detail,
      fraction: Math.min(1, (before + active.weight * within) / totalWeight),
    }
  }

  try {
    // Snapshot the DB first (see snapshotDb): the live container keeps serving
    // and editors keep saving while we build, and SQLite can't be safely read
    // mid-write, so the build works from a private copy.
    setStage('db')
    await snapshotDb()
    process.env.DATABASE_URI = `file:${BUILD_DB}`

    const { ok, total } = await publishStatic((p) => setStage(p.stage, p.current, p.total, p.detail))

    setStage('sync')
    const served = await syncToLocalNginx()
    if (served) log(`synced snapshot → ${served}`)

    if (PUSH_IMAGE) setStage('push')
    const sha = (process.env.GIT_SHA || 'nogit').slice(0, 12)
    const image = PUSH_IMAGE
      ? await pushImage(`${sha}-${new Date().toISOString().slice(0, 10)}`)
      : 'not pushed (PUSH_IMAGE=false)'

    // Roll the new image out to the web host (skipped unless DEPLOY_SSH_HOST is set).
    if (DEPLOY_ENABLED) {
      setStage('deploy')
      log(await deployStatic())
    }

    const result: Result = {
      at: new Date().toISOString(),
      ok: true,
      reason,
      routes: ok,
      image,
      durationMs: Date.now() - started,
    }
    log(`publish ok — ${ok}/${total} routes → ${image}`)
    return result
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    log(`publish FAILED: ${message}`)
    return { at: new Date().toISOString(), ok: false, reason, error: message, durationMs: Date.now() - started }
  }
}

/** Start a run, or fold the request into the one already in flight. */
function trigger(reason: string): { accepted: boolean; note: string } {
  if (inFlight) {
    pendingReason = pendingReason ? `${pendingReason}, ${reason}` : reason
    return { accepted: true, note: 'a publish is already running; queued a follow-up' }
  }

  state.phase = 'queued'
  inFlight = (async () => {
    state.last = await runPublish(reason)
    state.phase = 'idle'
    state.startedAt = undefined
    state.reason = undefined
    state.progress = undefined
    await saveState()
    inFlight = null
    if (pendingReason) {
      const next = pendingReason
      pendingReason = null
      trigger(next)
    }
  })()
  return { accepted: true, note: 'publish started' }
}

/**
 * Auto-publish: wait for the edits to stop before spending a build.
 *
 * The pending run is recorded in `state` (not just a timer) so `/status` can
 * tell the admin a publish is coming — otherwise someone publishes a document,
 * sees "idle", and assumes nothing happened.
 */
function triggerDebounced(reason: string): string {
  if (debounceTimer) clearTimeout(debounceTimer)
  const dueAt = new Date(Date.now() + DEBOUNCE_MS).toISOString()
  state.pending = { reason, dueAt }
  log(`auto-publish queued (${reason}) — runs at ${dueAt} unless more changes arrive`)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    state.pending = undefined
    trigger(reason)
  }, DEBOUNCE_MS)
  void saveState()
  return `queued; runs in ${Math.round(DEBOUNCE_MS / 1000)}s unless more changes arrive`
}

/** Fire once per day at NIGHTLY_HOUR local time. */
function scheduleNightly() {
  const tick = () => {
    const now = new Date()
    const next = new Date(now)
    next.setHours(NIGHTLY_HOUR, 0, 0, 0)
    if (next <= now) next.setDate(next.getDate() + 1)
    const delay = next.getTime() - now.getTime()
    log(`next nightly publish at ${next.toISOString()}`)
    setTimeout(() => {
      trigger('nightly')
      tick()
    }, delay)
  }
  tick()
}

const server = createServer(async (req, res) => {
  const send = (code: number, body: unknown) => {
    res.writeHead(code, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }

  if (req.url === '/health') return send(200, { ok: true })

  if (!tokenMatches(req.headers['x-publish-token'])) return send(401, { error: 'Unauthorized' })

  if (req.method === 'GET' && req.url === '/status') {
    return send(200, {
      phase: state.phase,
      startedAt: state.startedAt,
      reason: state.reason,
      progress: state.progress,
      pending: state.pending,
      last: state.last,
    })
  }

  if (req.method === 'POST' && req.url?.startsWith('/publish')) {
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > MAX_BODY_BYTES) return send(413, { error: 'Body too large' })
    }
    const { reason = 'manual', debounce = false } = (() => {
      try {
        return JSON.parse(body || '{}')
      } catch {
        return {}
      }
    })()
    const note = debounce ? triggerDebounced(reason) : trigger(reason).note
    return send(202, { accepted: true, note, phase: state.phase })
  }

  send(404, { error: 'Not found' })
})

await loadState()
scheduleNightly()
server.listen(PORT, () => log(`listening on :${PORT} — image ${IMAGE}:${TAG}, nightly at ${NIGHTLY_HOUR}:00`))
