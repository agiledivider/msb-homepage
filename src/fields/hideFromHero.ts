import type { CheckboxField } from 'payload'

/**
 * Keeps a blog post or event out of the start-page hero (it still shows in
 * lists, feeds and on its own page). For recurring things like the weekly
 * Offene Tür, which would otherwise take the event face every week.
 * The hero query lives in src/lib/heroContent.ts. A ticked blog post also stays
 * off the start page's photo line (src/lib/latestPosts.ts), so blog posts pass
 * their own label.
 */
export const hideFromHeroField = ({
  label = 'Nicht im Startseiten-Hero zeigen',
  description = 'Erscheint weiter in Listen und auf der eigenen Seite, aber nicht im großen Karussell oben.',
} = {}): CheckboxField => ({
  name: 'hideFromHero',
  type: 'checkbox',
  label,
  defaultValue: false,
  admin: {
    position: 'sidebar',
    description,
  },
})
