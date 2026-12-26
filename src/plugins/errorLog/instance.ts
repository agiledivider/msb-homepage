import type { ErrorLog } from './errorLog'

// One per process: Next bundles this module more than once.
const KEY = Symbol.for('msb.errorLog')
const g = globalThis as { [KEY]?: ErrorLog }

/** The running error log; none in tests, builds, scripts and while the static site is made. */
export const errorLog = (): ErrorLog | undefined => g[KEY]

export const setErrorLog = (log: ErrorLog | undefined): void => {
  g[KEY] = log
}
