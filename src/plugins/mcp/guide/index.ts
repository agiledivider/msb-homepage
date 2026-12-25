import { editorial } from './editorial'
import { fieldReference } from './fields'
import { type GuideChapter, toMarkdown } from './format'
import { rules } from './rules'

export const GUIDE_TITLE = 'KI-Leitfaden'

/**
 * The guide every member's AI follows (S5.20): fixed rules, how we write, and
 * the fields. The one source for the MCP tool `redaktionsLeitfaden` and the
 * read-only page /admin/hilfe/ki-leitfaden. `origin` is this CMS's address.
 */
export const guideChapters = (origin: string): GuideChapter[] => [rules, editorial(origin), fieldReference]

export const guideMarkdown = (origin: string): string => toMarkdown(GUIDE_TITLE, guideChapters(origin))
