/**
 * S5.44: the CMS speaks German, and editors find the tutorial videos from the
 * sidebar and from the forms the videos explain. Video files are in Git LFS and
 * may be pointers in CI, so only their presence is checked here.
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import type { Field, Payload } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'
import { HELP_VIDEOS } from '@/plugins/help/videos'

let payload: Payload

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
})

const labels = (fields: Field[]): string[] =>
  fields.flatMap((f) => [
    ...('label' in f && typeof f.label === 'string' && !(f.admin && 'hidden' in f.admin && f.admin.hidden)
      ? [f.label]
      : []),
    ...('fields' in f ? labels(f.fields) : []),
  ])

describe('tutorial videos', () => {
  it('has video, captions, poster and chapters for each tutorial', () => {
    for (const { id, chapters } of HELP_VIDEOS) {
      for (const ext of ['mp4', 'vtt', 'jpg'])
        expect(existsSync(path.resolve('public/hilfe', `${id}.${ext}`)), `${id}.${ext}`).toBe(true)
      expect(chapters.length, id).toBeGreaterThan(2)
      const starts = chapters.map((c) => c.startS)
      expect(starts).toEqual([...starts].sort((a, b) => a - b))
    }
  })

  it.each([
    ['blog', 'blogbeitrag'],
    ['events', 'event'],
    ['payload-mcp-api-keys', 'ki-zugang'],
  ])('links the %s form to its video', (slug, video) => {
    const controls = payload.config.collections.find((c) => c.slug === slug)?.admin.components?.edit
      ?.beforeDocumentControls
    expect(JSON.stringify(controls)).toContain(`"video":"${video}"`)
  })
})

describe('the admin is German', () => {
  it('offers German only', () => {
    expect(Object.keys(payload.config.i18n.supportedLanguages ?? {})).toEqual(['de'])
  })

  it.each(['blog', 'events', 'payload-mcp-api-keys'])('has no English default labels on the %s form', (slug) => {
    const fields = payload.config.collections.find((c) => c.slug === slug)?.fields ?? []
    const english = [
      'Legacy Id',
      'Reading Time',
      'Published At',
      'User',
      'Label',
      'Description',
      'Find',
      'Create',
      'Update',
    ]
    expect(labels(fields).filter((l) => english.includes(l))).toEqual([])
  })
})
