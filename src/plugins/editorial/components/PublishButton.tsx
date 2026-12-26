'use client'

import { PublishButton as PayloadPublishButton } from '@payloadcms/ui'
import { useMainButton } from './mainButton'

/**
 * The native publish button, labelled with what it does for this user (the
 * publish gate decides the outcome): an editor submits for review and nothing
 * goes live; a reviewer publishes immediately, or plans it for the date in the
 * form. All of them save the form first.
 */
export function PublishButton() {
  return <PayloadPublishButton label={useMainButton().label} />
}
