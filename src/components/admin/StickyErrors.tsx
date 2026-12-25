'use client'

import { toast } from '@payloadcms/ui'
import type { ReactNode } from 'react'
import { keepErrorsOpen } from './keepErrorsOpen'

// Payload only has one duration for all messages (`admin.toast.duration`). Errors
// say what to do next, so they wait to be closed; "gespeichert" still goes away.
keepErrorsOpen(toast)

/** Admin provider (payload.config.ts): only loads the line above on every CMS page. */
export function StickyErrors({ children }: { children: ReactNode }) {
  return children
}
