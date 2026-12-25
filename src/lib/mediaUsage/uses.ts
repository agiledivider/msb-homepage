import { type Field, traverseFields } from 'payload'

/** What identifies a medium in other content: its id, and its file names in plain links. */
export type Medium = { id: number | string; files: string[] }

type Data = Record<string, unknown>
type Node = Data & { type: string }
/** The part of a sanitized Lexical editor that knows the fields inside a node (link, block, upload …). */
type NodeFields = Map<string, (args: { node?: Node }) => Field[] | null | undefined>

const isObject = (v: unknown): v is Data => typeof v === 'object' && v !== null

/** Is this stored relation value (an id, a populated doc, or a list of them) the medium? */
const pointsTo = (value: unknown, id: Medium['id']): boolean =>
  Array.isArray(value) ? value.some((v) => pointsTo(v, id)) : String(isObject(value) ? value.id : value) === String(id)

const decoded = (text: string) =>
  text.replace(/(?:%[0-9a-f]{2})+/gi, (escaped) => {
    try {
      return decodeURIComponent(escaped)
    } catch {
      return escaped
    }
  })

// `a.pdf` is not mentioned by a link to `a.pdf.zip` or `a.pdf-2`; the full stop after a sentence is fine.
const NAME_GOES_ON = /^(?:[\p{L}\p{N}_-]|\.[\p{L}\p{N}])/u

/** Uploads answer at /api/media/file/<name> and, from public/, at /media/<name>. */
export function linksToFile(text: string, files: string[]): boolean {
  if (!/media/.test(text)) return false
  const haystack = decoded(text).normalize('NFC')
  return files.some((file) =>
    [`/media/file/${file}`, `/media/${file}`]
      .map((path) => path.normalize('NFC'))
      .some((path) =>
        haystack
          .split(path)
          .slice(1)
          .some((rest) => !NAME_GOES_ON.test(rest)),
      ),
  )
}

/** References that show without a schema: links to the file, and `{ relationTo: 'media', value }`. */
function refersTo(value: unknown, medium: Medium): boolean {
  if (typeof value === 'string') return linksToFile(value, medium.files)
  if (!isObject(value)) return false
  if (value.relationTo === 'media' && pointsTo(value.value, medium.id)) return true
  return Object.values(value).some((v) => refersTo(v, medium))
}

const nodeFieldsOf = (field: Field): NodeFields | undefined =>
  field.type === 'richText'
    ? (field.editor as { editorConfig?: { features?: { getSubFields?: NodeFields } } } | undefined)?.editorConfig
        ?.features?.getSubFields
    : undefined

function nodeHolds(node: unknown, nodeFields: NodeFields, medium: Medium): boolean {
  if (!isObject(node)) return false
  const fieldsOf = nodeFields.get(String(node.type))
  // Without a node, Payload answers with every field the node type can have.
  const fields = fieldsOf?.({ node: node as Node }) ?? fieldsOf?.({}) ?? []
  if (isObject(node.fields) && fieldsHold(fields, node.fields, medium)) return true
  return Array.isArray(node.children) && node.children.some((child) => nodeHolds(child, nodeFields, medium))
}

/** Upload and relationship fields that store a bare media id, found through the schema. */
function fieldsHold(fields: Field[], data: Data, medium: Medium): boolean {
  let found = false
  traverseFields({
    fields,
    ref: data,
    fillEmpty: false,
    callback: ({ field, ref }) => {
      if (!('name' in field) || !field.name) return found
      const value = (ref as Data)[field.name]
      if ((field.type === 'upload' || field.type === 'relationship') && field.relationTo === 'media') {
        found ||= pointsTo(value, medium.id)
      }
      const nodeFields = nodeFieldsOf(field as Field)
      if (nodeFields && isObject(value)) found ||= nodeHolds(value.root, nodeFields, medium)
      return found
    },
  })
  return found
}

/** Does this entry (as stored, depth 0) use the medium anywhere: fields, blocks, rich text or plain links? */
export const usesMedium = (fields: Field[], doc: object, medium: Medium): boolean =>
  refersTo(doc, medium) || fieldsHold(fields, doc as Data, medium)
