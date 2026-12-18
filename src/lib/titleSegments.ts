/**
 * Split a page title into plain text and words written in capitals (S4.11).
 *
 * Names and abbreviations in capitals (SISTRIX, CNC, MOPA, ÖPNV) must never be
 * hyphenated: Safari ignores the minimum word length of S4.10 and splits them
 * ("SIS-TRIX"). Joining all segments gives back the title unchanged.
 */
export type TitleSegment = { kind: 'text' | 'unhyphenated'; text: string }

const WORD = /[\p{L}\p{N}]+/gu

/** At least two capitals and no lowercase letter: "SISTRIX", "UV", not "3D" or "MakerSpace". */
const isCapitalsWord = (word: string) => !/\p{Ll}/u.test(word) && (word.match(/\p{Lu}/gu)?.length ?? 0) >= 2

export function titleSegments(title: string): TitleSegment[] {
  const segments: TitleSegment[] = []
  let plain = ''
  let last = 0
  for (const match of title.matchAll(WORD)) {
    if (!isCapitalsWord(match[0])) continue
    plain += title.slice(last, match.index)
    if (plain) segments.push({ kind: 'text', text: plain })
    segments.push({ kind: 'unhyphenated', text: match[0] })
    plain = ''
    last = match.index + match[0].length
  }
  plain += title.slice(last)
  if (plain) segments.push({ kind: 'text', text: plain })
  return segments
}
