import { createHash } from 'node:crypto'

type Parts = { name: string; message: string; cause?: string; stack: string[] }

/** `Failed query: insert into "blog" (…) …` → `insert into blog`: one table that fails is one error. */
const shortQuery = (message: string) =>
  message.replace(
    /Failed query:\s*(\w+)[\s\S]*?\b(from|into|update|table)\s+[`"]?(\w+)[\s\S]*/i,
    (_, verb: string, _word: string, table: string) => `Failed query: ${verb} ${table}`,
  )

/** The database itself is the problem, whatever was asked of it. */
const DATABASE_BROKEN = /no such (table|column)|locked|SQLITE_(BUSY|CORRUPT|IOERR|FULL|READONLY|CANTOPEN|NOTADB)/

const withoutValues = (text: string) =>
  shortQuery(text)
    .replace(/(["'“„])[^"'“”„\n]*(["'”“])/g, '$1$2')
    .replace(/\b[0-9a-f]*\d[0-9a-f]*\b/gi, '#')
    .replace(/\d+/g, '#')

/**
 * Tells whether two errors are the same one (S6.12). Without the address: a
 * fault behind twenty posts is one error, whichever post was opened. Without
 * numbers and quoted values, which change from case to case.
 */
export function fingerprint({ name, message, cause = '', stack }: Parts): string {
  const what = DATABASE_BROKEN.test(cause) ? [cause] : [name, message, stack[0] ?? '']
  return createHash('sha256')
    .update([...what.map(withoutValues), withoutValues(cause)].join('\n'))
    .digest('hex')
    .slice(0, 16)
}
