/** The rules behind "Veröffentlichen" and "Entwurf speichern", one row per case; the hooks around them are covered in tests/integration. */
import { describe, expect, it } from 'vitest'
import { editorsIntent, goesOnlineLater, outcomeOf, type Write } from '@/plugins/editorial/saveRules'

const NOW = new Date('2027-01-01T12:00:00.000Z')
const AHEAD = '2027-01-02T12:00:00.000Z'
const PAST = '2026-12-01T12:00:00.000Z'

const editor = { id: 8, isReviewer: false }
const reviewer = { id: 7, isReviewer: true }
const live = { _status: 'published', reviewStatus: 'approved', title: 'Alt', folder: 1 }
const planned = { ...live, _status: 'draft', publishedAt: AHEAD }
const submitted = { _status: 'draft', reviewStatus: 'in_review', submittedAt: PAST, title: 'Neu' }

describe('what an editor’s change to live content means', () => {
  it.each([
    ['submit', { data: { title: 'Neu', _status: 'published' } }, live],
    ['submitIfLive', { data: { title: 'Neu' } }, live],
    ['draft', { data: { title: 'Neu', _status: 'draft' }, draft: true }, live],
    ['draft', { data: { _status: 'draft' }, draft: true }, live],
    ['unpublish', { data: { _status: 'draft' } }, live],
    ['unpublish', { data: { _status: 'draft' }, draft: true, unpublishAllLocales: true }, live],
    ['file', { data: { ...live, folder: 2 } }, live],
    ['fileBeside', { data: { folder: 2 } }, submitted],
  ])('%s: %j', (intent, save, newest) => {
    expect(editorsIntent(save, newest)).toBe(intent)
  })
})

it.each([
  ['the date sent', { publishedAt: AHEAD }, { publishedAt: PAST }, true],
  ['the date it already has', {}, { publishedAt: AHEAD }, true],
  ['a cleared date', { publishedAt: null }, { publishedAt: AHEAD }, false],
  ['now', { publishedAt: NOW.toISOString() }, undefined, false],
])('a reviewer’s publish waits for a date ahead: %s', (_name, data, newest, later) => {
  expect(goesOnlineLater(data, newest, NOW)).toBe(later)
})

describe('what becomes of a document', () => {
  const approved = { reviewStatus: 'approved', reviewNote: '', reviewedBy: 7 }
  const inReview = { _status: 'draft', reviewStatus: 'in_review', submittedAt: NOW.toISOString() }
  const publish = { _status: 'published' }
  const edit = { _status: 'draft', title: 'Weiter' }

  it.each<[string, Omit<Write, 'now'>, Record<string, unknown>]>([
    ['a reviewer publishes', { data: publish, original: submitted, user: reviewer }, approved],
    ['a reviewer plans', { intent: 'schedule', data: edit, original: submitted, user: reviewer }, approved],
    ['an editor submits', { data: publish, original: submitted, user: editor }, inReview],
    ['a write without a status, live', { intent: 'submitIfLive', data: edit, original: live, user: editor }, inReview],
    ['the same over a draft', { intent: 'submitIfLive', data: edit, original: { _status: 'draft' }, user: editor }, {}],
    ['a live entry is filed', { data: { ...live, folder: 2 }, original: live, user: editor }, {}],
    ['a planned one is edited', { data: edit, original: planned, user: editor }, { reviewStatus: 'draft' }],
    ['a planned one is filed', { data: { ...planned, folder: 2 }, original: planned, user: editor }, {}],
    ['a submitted one is edited', { data: edit, original: submitted, user: editor }, { submittedAt: null }],
    [
      'a form from before the approval was taken back',
      { data: { ...submitted, reviewStatus: 'approved' }, original: submitted, user: reviewer },
      { reviewStatus: 'in_review' },
    ],
    [
      'an editor restores a version that was live',
      { data: live, original: submitted, isRestore: true, user: editor },
      { _status: 'draft', reviewStatus: 'in_review', reviewNote: null, reviewedBy: null, submittedAt: null },
    ],
  ])('%s', (_name, write, changes) => {
    expect(outcomeOf({ ...write, now: NOW })).toEqual({ changes })
  })

  it.each<[string, Omit<Write, 'now'>, number]>([
    ['an editor taking it offline', { intent: 'unpublish', data: {}, original: live, user: editor }, 403],
    ['a date ahead at the last moment', { data: publish, original: planned, user: reviewer }, 409],
  ])('refuses %s', (_name, write, status) => {
    expect(outcomeOf({ ...write, now: NOW })).toMatchObject({ status })
  })
})
