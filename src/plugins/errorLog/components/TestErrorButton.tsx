'use client'

import { Button } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

type PushStatus = { configured: boolean; last: { at: number; ok: boolean } | null }

const TEXT = {
  idle: 'Löst einen harmlosen Fehler aus und schickt dazu eine Nachricht, die als Test gekennzeichnet ist.',
  running: 'Der Testfehler ist ausgelöst, die Nachricht ist unterwegs …',
  sent: 'Geklappt: Der Testfehler steht in der Liste, und die Nachricht ist verschickt.',
  failed: 'Der Testfehler steht in der Liste, aber die Nachricht konnte nicht verschickt werden.',
  noPush:
    'Geklappt: Der Testfehler steht in der Liste. Eine Nachricht gibt es nicht, weil keine Adresse eingerichtet ist.',
  tooMany: 'So viele Tests hintereinander sind nicht möglich. Bitte in einer Stunde noch einmal versuchen.',
  broken: 'Der Testfehler ließ sich nicht auslösen. Bitte die Seite neu laden und noch einmal versuchen.',
} as const
type State = keyof typeof TEXT

const ASK_EVERY_MS = 1_000
const ASK_TIMES = 45 // three attempts of 10 s and the pauses between them

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** "Testfehler auslösen": a real server error on purpose, then waits for its push message. */
export function TestErrorButton({ apiRoute }: { apiRoute: string }) {
  const router = useRouter()
  const [state, setState] = useState<State>('idle')

  const askPush = async (): Promise<PushStatus> => {
    const res = await fetch(`${apiRoute}/errors/push`, { credentials: 'include', cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return res.json()
  }

  const run = async (): Promise<State> => {
    const before = await askPush()
    const res = await fetch(`${apiRoute}/errors/test`, { method: 'POST', credentials: 'include' })
    if (res.status === 429) return 'tooMany'
    if (res.status !== 500) return 'broken' // the test error itself is a 500
    router.refresh()
    if (!before.configured) return 'noPush'
    for (let i = 0; i < ASK_TIMES; i++) {
      await pause(ASK_EVERY_MS)
      const { last } = await askPush()
      if (last && last.at !== before.last?.at) return last.ok ? 'sent' : 'failed'
    }
    return 'failed'
  }

  const start = async () => {
    setState('running')
    setState(await run().catch(() => 'broken' as const))
    router.refresh()
  }

  return (
    <div style={{ margin: '0 0 24px' }}>
      <Button buttonStyle="secondary" disabled={state === 'running'} onClick={start}>
        Testfehler auslösen
      </Button>
      <p style={{ margin: '8px 0 0', color: 'var(--theme-elevation-600)' }} role="status">
        {TEXT[state]}
      </p>
    </div>
  )
}
