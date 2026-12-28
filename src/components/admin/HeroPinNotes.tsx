'use client'

import { useConfig, useField, useFormFields } from '@payloadcms/ui'
import { useEffect, useState } from 'react'
import { eventPinProblem, postPinProblem } from '@/lib/heroPins'
import type { Blog, Event } from '@/payload-types'

/** The live state of the chosen entry; undefined until it is known, and when it can't be looked up. */
function useChosen<T extends Blog | Event>(collection: 'blog' | 'events'): T | undefined {
  const { value: id } = useField<number | null>()
  const { config } = useConfig()
  const [doc, setDoc] = useState<T>()
  useEffect(() => {
    setDoc(undefined)
    if (!id) return
    const left = new AbortController()
    fetch(`${config.routes.api}/${collection}/${id}?depth=0`, {
      credentials: 'include',
      signal: AbortSignal.any([left.signal, AbortSignal.timeout(20_000)]),
    })
      .then(async (res) => {
        if (res.ok) setDoc((await res.json()) as T)
      })
      .catch(() => {}) // only a hint: without an answer there is none
    return () => left.abort()
  }, [collection, id, config.routes.api])
  return doc
}

const Note = ({ text }: { text: string | undefined }) => (
  <div role="status">{text ? <p className="msb-text-hint">{text}</p> : null}</div>
)

/** Below "Angepinnter Beitrag": why the carousel doesn't show it (S5.47). */
export function PostPinNote() {
  const post = useChosen<Blog>('blog')
  const until = useFormFields(([fields]) => fields.pinnedPostUntil?.value as string | null | undefined)
  return <Note text={post && postPinProblem(post, until, new Date())} />
}

/** Below "Angepinntes Event". */
export function EventPinNote() {
  const event = useChosen<Event>('events')
  return <Note text={event && eventPinProblem(event, new Date())} />
}
