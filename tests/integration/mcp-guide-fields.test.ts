/**
 * S5.20: a new or changed CMS field isn't finished until the AI guide covers it.
 *
 * Walks the real config and compares every field an AI can write with the field
 * reference in src/plugins/mcp/guide/fields.ts: a field needs its own entry, and
 * fields inside a group or list are named in that entry in `backticks`. A field
 * that is not for the AI belongs on NOT_FOR_AI, with the reason.
 */
import type { Block, Field, Payload, TabAsField } from 'payload'
import { beforeAll, describe, expect, it } from 'vitest'
import { BLOCK_FIELDS, COLLECTION_FIELDS, type FieldTexts, NOT_FOR_AI } from '@/plugins/mcp/guide/fields'

const WHERE = 'src/plugins/mcp/guide/fields.ts'
/** Added by Payload to every document, row and block; the tools explain `id` themselves. */
const PAYLOADS_OWN = ['id', 'createdAt', 'updatedAt', 'blockName', 'blockType']

let payload: Payload
/** `blog` → its fields, `block:prose` → its fields; filled from the config. */
const inConfig = new Map<string, Field[]>()

/** The fields that hold data; rows, collapsibles and unnamed tabs are only layout. */
const dataFields = (fields: (Field | TabAsField)[]): Field[] =>
  fields.flatMap((f): Field[] => {
    if ('name' in f && f.name) return f.type === 'ui' || PAYLOADS_OWN.includes(f.name) ? [] : [f as Field]
    if (f.type === 'tabs') return dataFields(f.tabs.map((t) => ({ ...t, type: 'tab' }) as TabAsField))
    return 'fields' in f ? dataFields(f.fields) : []
  })

const nameOf = (f: Field) => ('name' in f ? String(f.name) : '')
const inside = (f: Field): Field[] => ('fields' in f && Array.isArray(f.fields) ? dataFields(f.fields) : [])
/** Everything below a field, at any depth. */
const allInside = (f: Field): Field[] => inside(f).flatMap((c) => [c, ...allInside(c)])

const blocksIn = (f: Field): Block[] => {
  if (f.type === 'blocks') return f.blocks
  if (f.type !== 'richText') return []
  const { editorConfig } = f.editor as unknown as {
    editorConfig: { resolvedFeatureMap: Map<string, { sanitizedServerFeatureProps?: { blocks?: Block[] } }> }
  }
  return editorConfig.resolvedFeatureMap.get('blocks')?.sanitizedServerFeatureProps?.blocks ?? []
}

const collect = (key: string, fields: Field[]) => {
  if (inConfig.has(key)) return
  const own = dataFields(fields)
  inConfig.set(key, own)
  for (const f of own.flatMap((x) => [x, ...allInside(x)]))
    for (const block of blocksIn(f)) collect(`block:${block.slug}`, block.fields)
}

const textsOf = (key: string): FieldTexts | undefined =>
  key.startsWith('block:')
    ? BLOCK_FIELDS[key.slice('block:'.length)]?.fields
    : COLLECTION_FIELDS[key as keyof typeof COLLECTION_FIELDS]?.fields
const notForAi = (key: string, name?: string) =>
  name ? `${key}.${name}` in NOT_FOR_AI || (!key.startsWith('block:') && `*.${name}` in NOT_FOR_AI) : key in NOT_FOR_AI

/** What the guide doesn't say about these fields. */
const missingIn = (key: string, fields: Field[]): string[] => {
  if (notForAi(key)) return []
  const texts = textsOf(key)
  if (!texts) return [key]
  return fields.flatMap((f) => {
    const name = nameOf(f)
    if (notForAi(key, name)) return []
    const text = texts[name]
    if (!text) return [`${key}.${name}`]
    return allInside(f)
      .filter((child) => !text.includes(`\`${nameOf(child)}\``))
      .map((child) => `${key}.${name} → ${nameOf(child)}`)
  })
}

beforeAll(async () => {
  const { getPayloadClient } = await import('@/lib/getPayload')
  payload = await getPayloadClient()
  for (const slug of Object.keys(COLLECTION_FIELDS)) {
    const collection = payload.config.collections.find((c) => c.slug === slug)
    if (!collection) throw new Error(`no collection ${slug}`)
    collect(slug, collection.fields)
  }
})

describe('the AI guide covers the CMS', () => {
  it('describes every collection an AI may write', () => {
    const keys = payload.config.collections.find((c) => c.slug === ('payload-mcp-api-keys' as string))
    const writable = dataFields(keys?.fields ?? []).filter((f) => inside(f).some((c) => nameOf(c) === 'create'))
    expect(writable.map(nameOf).sort()).toEqual(Object.keys(COLLECTION_FIELDS).sort())
  })

  it('looks into groups, lists, page blocks and formatted text', () => {
    expect([...inConfig.keys()]).toEqual(
      expect.arrayContaining(['blog', 'block:prose', 'block:polaroidCard', 'block:anchor']),
    )
  })

  it('has an entry for every field an AI can write', () => {
    const missing = [...inConfig].flatMap(([key, fields]) => missingIn(key, fields))
    expect(missing, `The AI guide doesn't mention: ${missing.join(', ')}. Describe them in ${WHERE}`).toEqual([])
  })

  it('names a new field that nobody described', () => {
    const added: Field[] = [
      { name: 'neuesFeld', type: 'text' },
      { type: 'row', fields: [{ name: 'facts', type: 'group', fields: [{ name: 'parken', type: 'text' }] }] },
    ]
    expect(missingIn('workshops', dataFields(added))).toEqual(['workshops.neuesFeld', 'workshops.facts → parken'])
  })

  it('describes no field that is gone', () => {
    const exists = (key: string, name: string) => inConfig.get(key)?.some((f) => nameOf(f) === name)
    const described = [
      ...Object.keys(COLLECTION_FIELDS),
      ...Object.keys(BLOCK_FIELDS).map((slug) => `block:${slug}`),
    ].flatMap((key) => Object.keys(textsOf(key) ?? {}).map((name) => [key, name] as const))
    const excluded = Object.keys(NOT_FOR_AI).map((path) => path.split('.') as [string, string | undefined])

    const stale = [
      ...described.filter(([key, name]) => !exists(key, name)),
      ...excluded.filter(([key, name]) => {
        if (key === '*') return !Object.keys(COLLECTION_FIELDS).some((c) => exists(c, String(name)))
        return name ? !exists(key, name) : !inConfig.has(key)
      }),
    ]
    expect(
      stale.map((s) => s.join('.')),
      `Gone from the CMS, remove them from ${WHERE}`,
    ).toEqual([])
  })

  it('gives a reason for every field that is not for the AI', () => {
    expect(Object.entries(NOT_FOR_AI).filter(([, reason]) => reason.trim().length < 10)).toEqual([])
  })
})
