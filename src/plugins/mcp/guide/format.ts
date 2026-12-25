/** A paragraph, a bullet list, or text to copy as it is. `Backticks` mark names and values. */
export type GuidePart = string | { list: string[] } | { code: string }
export type GuideSection = { title: string; parts: GuidePart[] }
export type GuideChapter = { title: string; sections: GuideSection[] }

const partToMarkdown = (part: GuidePart): string => {
  if (typeof part === 'string') return part
  if ('list' in part) return part.list.map((item) => `- ${item}`).join('\n')
  return `\`\`\`\n${part.code}\n\`\`\``
}

/** The guide as an AI gets it; the CMS page renders the same chapters (GuideText.tsx). */
export const toMarkdown = (title: string, chapters: GuideChapter[]): string =>
  [
    `# ${title}`,
    ...chapters.flatMap((chapter) => [
      `## ${chapter.title}`,
      ...chapter.sections.flatMap((section) => [`### ${section.title}`, ...section.parts.map(partToMarkdown)]),
    ]),
  ].join('\n\n')
