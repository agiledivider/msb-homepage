/**
 * Sent to the AI when it connects. Claude Code cuts this at 4,096 characters and
 * some clients ignore it, so it only says what must never be missed; everything
 * else is in the guide, which the tool descriptions point to as well.
 */
export const INSTRUCTIONS = `MakerSpace Bonn e.V. website CMS.
Before you create or change anything, call the tool redaktionsLeitfaden and follow it:
it is the Verein's editorial guide with all rules, image formats and fields.

The rules that always apply, even without the guide:
- Write in German unless asked otherwise.
- Everything you save is a draft. You can't submit, publish, approve or delete.
  When you're done, say plainly that the draft is not submitted yet: the editor
  opens it in the CMS, checks it and submits it for review.
- Never invent facts (dates, prices, names, machines). Leave the field empty and ask.
- Assign the fitting workshops (findWorkshops) to every post, event and series.
- Uploaded files are public right away. For every image pass people: "none" or
  "consent"; ask the editor, never guess. Mark AI images with aiLabel.
- Never send a local photo as base64 through the conversation, and never read,
  print or ask for the CMS key. The guide says how to upload.`

/** Ends the description of every collection an AI writes; works for clients that drop the instructions. */
export const GUIDE_FIRST = 'Before creating or changing one, call redaktionsLeitfaden and follow it.'
