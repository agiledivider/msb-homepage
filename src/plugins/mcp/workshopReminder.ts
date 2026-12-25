import type { MCPPluginConfig } from '@payloadcms/plugin-mcp'
import type { PayloadRequest } from 'payload'

type OverrideResponse = NonNullable<
  NonNullable<NonNullable<MCPPluginConfig['collections']>['blog']>['overrideResponse']
>
type ToolResponse = Parameters<OverrideResponse>[0]
type Assignable = 'blog' | 'events' | 'series'
type Saved = { id: number; workshops?: unknown[] | null; series?: unknown }

/** The plugin's own words for a successful write; it calls the hook after finds and errors too. */
const SAVED = /^(Resource created|Document updated|Multiple documents updated)/

const isEmpty = (doc: Pick<Saved, 'workshops'>) => !doc.workshops?.length

const savedIds = (result: Record<string, unknown>): number[] =>
  (Array.isArray(result.docs) ? result.docs : [result]).flatMap((d: { id?: unknown }) =>
    typeof d.id === 'number' ? [d.id] : [],
  )

/** The newest version of these documents, as the key's owner may see them. */
const latest = async (collection: Assignable, ids: number[], req: PayloadRequest): Promise<Saved[]> => {
  if (!ids.length) return []
  const { docs } = await req.payload.find({
    collection,
    where: { id: { in: ids } },
    draft: true,
    depth: 0,
    pagination: false,
    overrideAccess: false,
    user: req.user,
    req,
  })
  return docs as unknown as Saved[]
}

const text = (ids: number[]) =>
  `Reminder: no workshop (Werkstatt) is assigned to ID ${ids.join(', ')}. Please check findWorkshops and set all that clearly fit; leaving it empty is fine if none does.`
const seriesText = (ids: number[]) =>
  `Reminder: ID ${ids.join(', ')} has no workshop (Werkstatt), but its series does. Please take over the series' workshops, unless this date is different.`

/** One friendly line for what was just saved, or nothing. */
async function reminder(collection: Assignable, result: Record<string, unknown>, req: PayloadRequest) {
  // Read again: with `select` the answer may not contain the field.
  const open = (await latest(collection, savedIds(result), req)).filter(isEmpty)
  if (!open.length) return undefined
  const inSeries = open.filter((d): d is Saved & { series: number } => typeof d.series === 'number')
  if (!inSeries.length) return text(open.map((d) => d.id))

  // A date of a series without workshops is as complete as its series.
  const series = await latest('series', [...new Set(inSeries.map((d) => d.series))], req)
  const withWorkshops = new Set(series.filter((s) => !isEmpty(s)).map((s) => s.id))
  const alone = open.filter((d) => typeof d.series !== 'number').map((d) => d.id)
  const behindSeries = inSeries.filter((d) => withWorkshops.has(d.series)).map((d) => d.id)
  return [alone.length && text(alone), behindSeries.length && seriesText(behindSeries)].filter(Boolean).join(' ')
}

/** Tells the AI when it saved a post, event or series without a workshop (S5.20). Never an error. */
export const remindOfWorkshops = (collection: Assignable): OverrideResponse => {
  const override = async (
    response: ToolResponse,
    result: Record<string, unknown>,
    req: PayloadRequest,
  ): Promise<ToolResponse> => {
    const [first, ...rest] = response.content
    if (!first || !SAVED.test(first.text)) return response
    try {
      const line = await reminder(collection, result, req)
      return line ? { ...response, content: [{ ...first, text: `${first.text}\n\n${line}` }, ...rest] } : response
    } catch (err) {
      // The draft is saved; a missing reminder must not look like a failure.
      req.payload.logger.warn({ err, msg: `mcp: no workshop check for ${collection}` })
      return response
    }
  }
  // The plugin types the hook as synchronous but returns it from an async tool, which awaits it.
  return override as unknown as OverrideResponse
}
