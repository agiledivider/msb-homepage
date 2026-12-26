import { currentContext } from './context'
import { type Entry, type Seen, toEntry } from './entry'
import { cutoff, dayOf, ErrorFiles, isOver, type State } from './files'
import { type ErrorGroup, groupErrors } from './groups'
import { isServerError } from './isServerError'
import { type NtfyConfig, type PushDeps, sendPush } from './push'
import { decide, type PushState, settle, testsLeft } from './pushPolicy'

/** Limits against a flood: enough to find the cause, never enough to fill the disk (14 × 2 MB). */
export const LIMITS = { perGroupAndDay: 20, groupsPerDay: 300, bytesPerDay: 2_000_000 }
const SAME_SIGHTING_MS = 5_000
const SAVE_EVERY_MS = 5_000
const COMPLAIN_EVERY_MS = 60 * 60_000

export type ErrorLogDeps = {
  dir: string
  now: () => number
  secrets: string[]
  version?: string
  ntfy: NtfyConfig | null
  /** Our own failures go here, never into the logger that this class listens to. */
  complain: (message: string) => void
} & PushDeps

export type Overview = {
  groups: ErrorGroup[]
  /** Errors beyond the daily limits: counted, but not recorded. */
  omitted: number
  /** The last error couldn't be written, e.g. because the disk is full. */
  writeFailed: boolean
  push: { configured: boolean; testsOnly: boolean; last: PushState['last'] }
}

type Today = { day: string; bytes: number; perGroup: Map<string, number> }

/**
 * Records server errors and tells the admins (S6.12). Nothing here may throw or
 * wait: it runs inside requests that have failed already. The few writes are
 * synchronous and small, and in a flood repeats are only counted in memory.
 */
export class ErrorLog {
  private readonly files: ErrorFiles
  private readonly seen = new WeakMap<object, number>()
  private state: State
  private today: Today | null = null
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private writeFailed = false
  private complainedAt = Number.NEGATIVE_INFINITY

  constructor(private readonly deps: ErrorLogDeps) {
    this.files = new ErrorFiles(deps.dir)
    this.state = this.files.readState()
  }

  /** Records one error, unless a visitor or editor caused it. */
  capture(seen: Seen): void {
    try {
      const now = this.deps.now()
      if (!isServerError(seen.error, currentContext()) || this.isKnownSighting(seen.error, now)) return
      const entry = toEntry(seen, { now: new Date(now), secrets: this.deps.secrets, version: this.deps.version })
      this.record(entry, now)
      this.notify(entry, now)
    } catch (err) {
      this.complain(err)
    }
  }

  overview(): Overview {
    const now = this.deps.now()
    this.prune()
    const entries = this.files.days().flatMap((day) => this.files.read(day))
    return {
      groups: groupErrors(entries, Object.values(this.state.days), cutoff(now)),
      omitted: Object.values(this.state.days).reduce((sum, day) => sum + day.omitted, 0),
      writeFailed: this.writeFailed,
      push: this.pushStatus(),
    }
  }

  mayTest = (): boolean => testsLeft(this.state.push, this.deps.now()) > 0

  pushStatus = (): Overview['push'] => ({
    configured: this.deps.ntfy !== null,
    testsOnly: this.deps.ntfy?.testsOnly ?? false,
    last: this.state.push.last,
  })

  /** Deletes what is older than 14 days; runs every hour, also when no error comes in. */
  prune(): void {
    try {
      const now = this.deps.now()
      this.files.prune(now)
      const { days, push } = this.state
      for (const day of Object.keys(days)) if (isOver(day, now)) delete days[day]
      for (const [group, { nextAt }] of Object.entries(push.groups)) if (nextAt < cutoff(now)) delete push.groups[group]
    } catch (err) {
      this.complain(err)
    }
  }

  /** When the server stops: writes counts that are still only in memory. */
  close(): void {
    if (this.saveTimer) this.save()
  }

  private save(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer)
    this.saveTimer = null
    try {
      this.files.writeState(this.state)
    } catch (err) {
      this.failedToWrite(err)
    }
  }

  /** Several places can report the same error: Payload logs it and Next gets it, too. */
  private isKnownSighting(error: unknown, now: number): boolean {
    if (typeof error !== 'object' || error === null) return false
    const before = this.seen.get(error)
    if (before !== undefined && now - before < SAME_SIGHTING_MS) return true
    this.seen.set(error, now)
    return false
  }

  private record(entry: Entry, now: number): void {
    try {
      const today = this.openDay(dayOf(now))
      const recorded = today.perGroup.get(entry.group) ?? 0
      const full = today.bytes >= LIMITS.bytesPerDay || (recorded === 0 && today.perGroup.size >= LIMITS.groupsPerDay)
      if (full || recorded >= LIMITS.perGroupAndDay) {
        this.count(today.day, recorded > 0 ? entry.group : null, now)
        return
      }
      today.bytes += this.files.append(today.day, entry)
      today.perGroup.set(entry.group, recorded + 1)
      this.writeFailed = false
    } catch (err) {
      this.failedToWrite(err)
    }
  }

  private openDay(day: string): Today {
    if (this.today?.day === day) return this.today
    const today: Today = { day, bytes: 0, perGroup: new Map() }
    for (const entry of this.files.read(day)) {
      today.bytes += Buffer.byteLength(JSON.stringify(entry)) + 1
      today.perGroup.set(entry.group, (today.perGroup.get(entry.group) ?? 0) + 1)
    }
    this.today = today
    return today
  }

  private count(day: string, group: string | null, now: number): void {
    this.state.days[day] ??= { more: {}, omitted: 0 }
    const counts = this.state.days[day]
    if (group === null) counts.omitted++
    else counts.more[group] = { count: (counts.more[group]?.count ?? 0) + 1, last: now }
    this.saveSoon()
  }

  private notify(entry: Entry, now: number): void {
    const { ntfy } = this.deps
    const isTest = entry.kind === 'test'
    // Tests are limited without a push address, too; other errors would then never count as reported.
    if ((!ntfy || ntfy.testsOnly) && !isTest) return
    const push = decide(this.state.push, entry.group, isTest, now)
    if (!push || !ntfy) {
      this.saveSoon()
      return
    }
    // Saved before sending: a server that crashes on this error must not report it on every start.
    this.save()
    void sendPush(ntfy, entry, push, this.deps).then((ok) => {
      settle(this.state.push, entry.group, push, ok, this.deps.now())
      if (!ok) this.complain('the push message could not be sent')
      this.save()
    })
  }

  private saveSoon(): void {
    this.saveTimer ??= setTimeout(() => this.save(), SAVE_EVERY_MS).unref()
  }

  private failedToWrite(err: unknown): void {
    this.writeFailed = true
    this.complain(err)
  }

  /** At most one line per hour, and only the kind of failure: a flood must not flood the log either. */
  private complain(problem: unknown): void {
    const now = this.deps.now()
    if (now - this.complainedAt < COMPLAIN_EVERY_MS) return
    this.complainedAt = now
    const { code, name } = (typeof problem === 'object' && problem !== null ? problem : {}) as Record<string, unknown>
    this.deps.complain(`error log: ${typeof problem === 'string' ? problem : `not working (${code ?? name})`}`)
  }
}
