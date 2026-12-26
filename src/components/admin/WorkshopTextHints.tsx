'use client'

import { useFormFields } from '@payloadcms/ui'
import { reduceFieldsToValues } from 'payload/shared'
import { introHint, pageTextHint } from '@/lib/workshopSeo'

/**
 * Tell an editor when a workshop says too little for people who search for it
 * (S10.5). They follow what is typed and never keep anyone from saving.
 */

const Hint = ({ text }: { text: string | null }) => (text ? <p className="msb-text-hint">{text}</p> : null)

/** Below the intro ("Einleitung der Seite"). */
export function WorkshopIntroHint() {
  return <Hint text={useFormFields(([fields]) => introHint(fields.promise?.value as string | null | undefined))} />
}

/** Above the lists that carry most of a page's text. */
export function WorkshopPageTextHint() {
  return <Hint text={useFormFields(([fields]) => pageTextHint(reduceFieldsToValues(fields, true)))} />
}
