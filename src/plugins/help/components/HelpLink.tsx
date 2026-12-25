'use client'

import { useDocumentInfo } from '@payloadcms/ui'
import { HELP_PATH } from '../videos'

/**
 * "Anleitung" next to the buttons of a new, unsaved document (a saved one needs
 * the room for its status). A new tab, so nothing typed so far is lost.
 */
export function HelpLink({ video }: { video: string }) {
  const { id } = useDocumentInfo()
  if (id) return null
  return (
    <a
      href={`/admin${HELP_PATH}#${video}`}
      target="_blank"
      rel="noreferrer"
      className="btn btn--style-secondary btn--size-small"
      style={{ margin: 0, whiteSpace: 'nowrap' }}
    >
      Anleitung ↗
    </a>
  )
}
