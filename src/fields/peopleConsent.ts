import type { SelectField } from 'payload'

/**
 * S1.10: photos of recognisable people only with their consent (Vorstand
 * decision, msb-datenschutz `homepage.md` 6.3). Every image records the answer;
 * whoever uploads a new one (an editor in the CMS, or Claude via MCP) must give it.
 *
 * `open` marks images from before this rule and seeded images: nobody has
 * answered yet. It can't be chosen for a new upload, and an image that has an
 * answer can't go back to it.
 */
export { isImage as isPhotoType }

export const PEOPLE_ANSWERS = ['none', 'consent'] as const
export type PeopleAnswer = (typeof PEOPLE_ANSWERS)[number]
export type PeopleValue = PeopleAnswer | 'open'

export const PEOPLE_RULE =
  'Erkennbare Personen nur mit ihrer Einwilligung. Die Einwilligung nennt die Kanäle (Website, Instagram, Facebook, LinkedIn); bei Kindern willigen die Eltern ein.'

/** Photos and other raster images; SVG is logos and icons, never a photo. */
const isImage = (mimeType: unknown) =>
  typeof mimeType === 'string' && mimeType.startsWith('image/') && mimeType !== 'image/svg+xml'

type Ctx = {
  operation?: string
  mimeType?: unknown
  previous?: unknown
  hasUser: boolean
}

/** True, or the message an editor sees. Pure, so it is table-tested. */
export function checkPeople(value: unknown, { operation, mimeType, previous, hasUser }: Ctx): true | string {
  if (!isImage(mimeType)) return true // PDFs and SVGs: no question
  if (value === 'none' || value === 'consent') return true
  if (!hasUser) return true // seeds and scripts without a user: recorded as open
  if (operation === 'update' && previous === 'open' && value === 'open') return true // catch up later
  return `Bitte angeben, ob erkennbare Personen zu sehen sind. ${PEOPLE_RULE}`
}

export const peopleConsentField = (): SelectField => ({
  name: 'people',
  type: 'select',
  label: 'Personen auf dem Bild',
  options: [
    { label: 'Keine erkennbaren Personen', value: 'none' },
    { label: 'Erkennbare Personen, Einwilligung liegt vor', value: 'consent' },
    { label: 'Noch nicht geklärt', value: 'open' },
  ],
  // `open` is only offered while it is the stored answer.
  filterOptions: ({ options, data }) =>
    (data as { people?: unknown } | undefined)?.people === 'open'
      ? options
      : options.filter((o) => (typeof o === 'string' ? o : o.value) !== 'open'),
  validate: (value, { operation, data, previousValue, req }) =>
    checkPeople(value, {
      operation,
      mimeType: (data as { mimeType?: unknown }).mimeType,
      previous: previousValue,
      hasUser: Boolean(req.user),
    }),
  hooks: {
    // Images nobody answered for (seeds, scripts) are marked as open, so the
    // media list shows what still needs checking.
    beforeChange: [
      ({ value, data, originalDoc }) => value ?? (isImage(data?.mimeType ?? originalDoc?.mimeType) ? 'open' : value),
    ],
  },
  admin: {
    position: 'sidebar',
    description: PEOPLE_RULE,
    condition: (data) => !data?.mimeType || isImage(data.mimeType),
  },
})
