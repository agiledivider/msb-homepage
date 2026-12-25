import type { MediaUsage } from './find'
import { STATE_LABELS, usageDay } from './labels'

const MAX_NAMED = 5
const LIST = new Intl.ListFormat('de-DE')

/** `Event „Offene Tür“ (01.03.2027 · Entwurf)` */
const place = ({ kind, title, date, state }: MediaUsage) => {
  const details = [date && usageDay(date), state !== 'live' && STATE_LABELS[state]].filter(Boolean)
  return `${kind} „${title}“${details.length ? ` (${details.join(' · ')})` : ''}`
}

/** Why a medium was not deleted (S9.9). `hidden`: how many more entries use it that the user may not read. */
export function refusalText(filename: string, usages: MediaUsage[], hidden: number): string {
  const more = usages.length - MAX_NAMED
  const places = usages.slice(0, MAX_NAMED).map(place)
  if (more > 0) places.push(more === 1 ? 'eine weitere' : `${more} weitere`)
  if (hidden > 0) {
    places.push(
      hidden === 1 ? 'ein Eintrag, den du nicht sehen darfst' : `${hidden} Einträge, die du nicht sehen darfst`,
    )
  }
  const text = `„${filename}“ wurde nicht gelöscht, weil es noch verwendet wird: ${LIST.format(places)}.`
  return more > 0 ? `${text} Alle Stellen stehen beim Medium unter „Verwendet in“.` : text
}
