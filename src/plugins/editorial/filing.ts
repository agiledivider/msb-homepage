/** Fields that change when a document is only filed elsewhere, not edited. */
const FILING_FIELDS = new Set(['folder', 'updatedAt'])

const idOf = (v: unknown) => (v && typeof v === 'object' && 'id' in v ? (v as { id: unknown }).id : (v ?? null))

/** True when a save leaves everything but the folder as it was. An unsure comparison counts as a change. */
export const sameContent = (data: Record<string, unknown>, original: Record<string, unknown> | undefined): boolean =>
  Object.keys(data).every(
    (k) => FILING_FIELDS.has(k) || JSON.stringify(data[k] ?? null) === JSON.stringify(original?.[k] ?? null),
  )

/**
 * True when an update to a published document changes nothing but its folder.
 * Filing isn't an edit, so it must not send a live page back to review. Any
 * other difference (or an unsure comparison) counts as an edit: the safe side.
 */
export const onlyFiled = (data: Record<string, unknown>, original: Record<string, unknown> | undefined): boolean => {
  if (original?._status !== 'published') return false
  if (idOf(data.folder) === idOf(original.folder)) return false
  return sameContent(data, original)
}
