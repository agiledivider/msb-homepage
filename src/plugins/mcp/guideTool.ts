import { siteOrigin } from '@/lib/requestSecurity'
import { guideMarkdown } from './guide'

/** `redaktionsLeitfaden`: the whole editorial guide, without arguments, for every AI (S5.20). */
export const makeGuideTool = () => ({
  name: 'redaktionsLeitfaden',
  description:
    'Call this first, once per conversation, before you create or change anything in this CMS. ' +
    "Returns the Verein's editorial guide in German: fixed rules, tone, title lengths, which image fits where, " +
    'how to upload pictures, recurring events, dates from flyers, assigning workshops, and what every field is for.',
  parameters: {},
  handler: async () => ({ content: [{ type: 'text' as const, text: guideMarkdown(siteOrigin(process.env)) }] }),
})
