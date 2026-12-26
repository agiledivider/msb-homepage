import { berlinDay, berlinIso } from './eventTime'
import type { OpenTime } from './openingHours'

/** The space itself, as search engines get it (S10.5). The one place its name and address are written for them. */

export const SPACE_NAME = 'MakerSpace Bonn'

export const SPACE_ADDRESS = {
  '@type': 'PostalAddress',
  streetAddress: 'Kennedyallee 18',
  postalCode: '53175',
  addressLocality: 'Bonn',
  addressCountry: 'DE',
}

/** As typed for people ("0228 …") → with the country code and without spaces ("+49228…"); undefined for anything that isn't clearly one phone number. */
export function internationalPhone(typed: string | null | undefined): string | undefined {
  const digits = (typed ?? '').replace('(0)', '').replace(/[\s()/.–-]/g, '')
  const international = digits.replace(/^00/, '+').replace(/^0/, '+49')
  return /^\+[1-9]\d{7,14}$/.test(international) ? international : undefined
}

/** Google's form for hours that hold on certain dates only: the same day in validFrom and validThrough. */
function openOn({ start, end }: OpenTime) {
  const day = berlinDay(start)
  const time = (at: Date) => berlinIso(at).slice(11, 19)
  return {
    '@type': 'OpeningHoursSpecification',
    validFrom: day,
    validThrough: day,
    opens: time(start),
    closes: time(end),
  }
}

/**
 * LocalBusiness although we are a Verein: it is the only type for which Google
 * reads address and opening hours, and schema.org means any "branch of an
 * organization" by it. None of its subtypes (Store, Library …) fits.
 * Fields: https://developers.google.com/search/docs/appearance/structured-data/local-business (read 2026-12-26).
 */
export function spaceJsonLd({
  phone,
  openDoors,
  origin,
}: {
  phone?: string | null
  openDoors: OpenTime[]
  origin: string
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    // The same on every page, so search engines see one space and not six.
    '@id': `${origin}/#makerspace`,
    name: SPACE_NAME,
    url: `${origin}/`,
    address: SPACE_ADDRESS,
    telephone: internationalPhone(phone),
    openingHoursSpecification: openDoors.length ? openDoors.map(openOn) : undefined,
  }
}
