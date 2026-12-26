/** The part of `text` before the first `separator`; all of it when there is none. */
export function textBefore(text: string, separator: string): string {
  const at = text.indexOf(separator)
  return at < 0 ? text : text.slice(0, at)
}
