import { type Config, defaultLoggerOptions } from 'payload'
import { errorLog } from './instance'

const ERROR_LEVEL = 50

const textOf = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

/**
 * Hands a log line to the error log. A line is `(err)`, `({ err, msg }, msg)`
 * or only a text. Of other fields just `reason` and `detail` are used: the rest
 * can be anything, e.g. who did it.
 */
export function captureLogLine(args: unknown[]): void {
  const [first, second] = args
  if (first instanceof Error) {
    errorLog()?.capture({ error: first, note: textOf(second) })
    return
  }
  const fields = (typeof first === 'object' && first !== null ? first : {}) as Record<string, unknown>
  const note = textOf(second) ?? textOf(fields.msg)
  if (fields.err) {
    errorLog()?.capture({ error: fields.err, note })
    return
  }
  const text = [textOf(first) ?? note, textOf(fields.reason), textOf(fields.detail)].filter(Boolean).join(': ')
  if (text) errorLog()?.capture({ error: text })
}

/**
 * Payload's own logger, unchanged, but errors also go into the error log
 * (S6.12). This is where they come together: Payload logs what fails in its
 * REST API and admin, and our jobs and plugins log here, too.
 */
export const watchedLogger: Config['logger'] = {
  destination: defaultLoggerOptions,
  options: {
    // Payload adds a name to a configured logger; without it the output looks as before.
    formatters: { bindings: ({ name: _, ...rest }) => rest },
    hooks: {
      logMethod(args, method, level) {
        if (level >= ERROR_LEVEL) captureLogLine(args)
        method.apply(this, args)
      },
    },
  },
}
