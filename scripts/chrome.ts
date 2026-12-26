/**
 * Headless Chrome for the screenshot scripts (hero-shots.ts, shots.ts): start it,
 * talk to one page over the Chrome DevTools Protocol (CDP), stop it.
 */
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const CHROME = process.env.CHROME_BIN || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'

export type Cdp = Awaited<ReturnType<typeof launch>>

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Minimal CDP client over the browser websocket, one flattened page session, in a fresh browser profile. */
export async function launch() {
  const profile = mkdtempSync(path.join(tmpdir(), 'msb-chrome-'))
  const proc = spawn(
    CHROME,
    ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--hide-scrollbars', 'about:blank'],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  )
  const wsUrl = await new Promise<string>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Chrome did not start (set CHROME_BIN?)')), 15_000)
    proc.stderr.on('data', (d: Buffer) => {
      const [, url] = /DevTools listening on (ws:\/\/\S+)/.exec(d.toString()) ?? []
      if (url) {
        clearTimeout(t)
        resolve(url)
      }
    })
    proc.on('error', reject)
  })
  const ws = new WebSocket(wsUrl)
  await new Promise((r, j) => {
    ws.onopen = r
    ws.onerror = j
  })
  let id = 0
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  const listeners: Array<(method: string, params: unknown) => void> = []
  ws.onmessage = (ev) => {
    const msg = JSON.parse(String(ev.data)) as {
      id?: number
      result?: unknown
      error?: { message: string }
      method?: string
      params?: unknown
    }
    if (msg.id !== undefined) {
      const p = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) p?.reject(new Error(msg.error.message))
      else p?.resolve(msg.result)
    } else if (msg.method) for (const l of listeners) l(msg.method, msg.params)
  }
  // If Chrome dies, its answers never come: fail the open calls instead of waiting forever.
  ws.onclose = () => {
    for (const p of pending.values()) p.reject(new Error('Chrome is gone'))
    pending.clear()
  }
  let sessionId: string | undefined
  const send = <T = Record<string, unknown>>(method: string, params: object = {}) =>
    new Promise<T>((resolve, reject) => {
      if (ws.readyState !== WebSocket.OPEN) return reject(new Error('Chrome is gone'))
      const n = ++id
      pending.set(n, { resolve: resolve as (v: unknown) => void, reject })
      ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }))
    })
  /** Calls `listener` for every browser event from now on. */
  const onEvent = (listener: (method: string, params: unknown) => void) => listeners.push(listener)
  const waitFor = (method: string, ms: number) =>
    new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), ms)
      listeners.push((m) => {
        if (m === method) {
          clearTimeout(t)
          resolve()
        }
      })
    })

  const { targetId } = await send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' })
  sessionId = (await send<{ sessionId: string }>('Target.attachToTarget', { targetId, flatten: true })).sessionId
  await send('Page.enable')
  const evaluate = async <T>(expression: string) =>
    (
      await send<{ result: { value: T } }>('Runtime.evaluate', {
        expression,
        awaitPromise: true,
        returnByValue: true,
      })
    ).result.value
  const close = async () => {
    ws.close()
    // Ctrl-C in a terminal stops Chrome too; its exit event is over by then.
    if (proc.exitCode === null && proc.signalCode === null) {
      const exited = new Promise((r) => proc.once('exit', r))
      proc.kill()
      await exited
    }
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  return { send, onEvent, waitFor, evaluate, close }
}
