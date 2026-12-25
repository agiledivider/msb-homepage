import { APIError, type Collection, type CollectionBeforeDeleteHook, type CollectionBeforeOperationHook } from 'payload'
import { loadUsageSearch, type UsageSearch } from './find'
import { readableUsages } from './readable'
import { refusalText } from './refusal'

const SEARCH = 'mediaUsageSearch'

/**
 * Lets all media of one deletion share one read of the entries. It travels on
 * this operation's copy of the config, so the next deletion reads again.
 */
export const shareUsageSearch: CollectionBeforeOperationHook = ({ args, operation, req }) => {
  if (operation !== 'delete') return args
  let search: Promise<UsageSearch> | undefined
  const shared = () => {
    search ??= loadUsageSearch(req.payload, req)
    return search
  }
  const { collection } = args as { collection: Collection }
  const config = { ...collection.config, custom: { ...collection.config.custom, [SEARCH]: shared } }
  return { ...args, collection: { ...collection, config } } as typeof args
}

/** S9.9: refuses to delete a medium that is still used. Payload runs this before it removes the files. */
export const keepUsedMedia: CollectionBeforeDeleteHook = async ({ id, collection, req }) => {
  const [usagesOf, media] = await Promise.all([
    (collection.custom[SEARCH] as () => Promise<UsageSearch>)(),
    req.payload.findByID({ collection: 'media', id, depth: 0, req }),
  ])
  const usages = usagesOf(media)
  if (!usages.length) return
  const readable = await readableUsages(req, usages)
  throw new APIError(
    refusalText(media.filename ?? media.alt, readable, usages.length - readable.length),
    409,
    null,
    true,
  )
}
