/** The publication date of an entry (S5.22). Also used in the browser, so no server imports here. */

type Data = Record<string, unknown>

/** The date a save ends up with: a field left out of the request stays as it was. */
export const publicationDate = (data: Data, originalDoc: Data | undefined): unknown =>
  data.publishedAt === undefined ? originalDoc?.publishedAt : data.publishedAt

/** No date is never ahead. */
export const isAhead = (date: unknown, now: Date): boolean =>
  Boolean(date) && new Date(date as string).getTime() > now.getTime()
