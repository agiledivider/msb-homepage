import type { Entry } from './entry'
import type { DayCounts } from './files'

/** All occurrences of the same error, as one row on the errors page. */
export type ErrorGroup = { group: string; count: number; first: number; last: number; latest: [Entry, ...Entry[]] }

const SHOWN_PER_GROUP = 5

/** Newest first. `since`: older errors are left out, even if their file is still there. */
export function groupErrors(entries: Entry[], days: DayCounts[], since: number): ErrorGroup[] {
  const groups = new Map<string, ErrorGroup>()
  const recent = entries.filter((e) => Date.parse(e.at) >= since).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
  for (const entry of recent) {
    const at = Date.parse(entry.at)
    const group = groups.get(entry.group)
    if (!group) {
      groups.set(entry.group, { group: entry.group, count: 1, first: at, last: at, latest: [entry] })
      continue
    }
    group.count++
    group.first = at
    if (group.latest.length < SHOWN_PER_GROUP) group.latest.push(entry)
  }
  for (const { more } of days) {
    for (const [id, { count, last }] of Object.entries(more)) {
      const group = groups.get(id)
      if (!group || last < since) continue
      group.count += count
      group.last = Math.max(group.last, last)
    }
  }
  return [...groups.values()].sort((a, b) => b.last - a.last)
}
