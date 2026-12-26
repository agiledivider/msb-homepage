/** Structured data for search engines; nothing when there is nothing to say. */
export function JsonLd({ data }: { data: object | undefined }) {
  if (!data) return null
  // "<" is escaped, so a text from the CMS can't close the script tag.
  const json = JSON.stringify(data).replace(/</g, '\\u003c')
  // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON with every "<" escaped, not markup
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />
}
