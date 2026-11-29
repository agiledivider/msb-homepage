import type { Block } from 'payload'

/** Allowed anchor names: lower-case letters, digits and dashes (`tickets`, `zulip`). */
export const ANCHOR_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/**
 * Anchor — an invisible jump mark inside a Prose text, so other sites can link
 * straight to a section (`/datenschutz#tickets`). The name is set by hand and
 * stays put when the heading text changes; links from pretix, Vereinsruhe and
 * others depend on it, so don't rename one that is published.
 */
export const Anchor: Block = {
  slug: 'anchor',
  interfaceName: 'AnchorBlock',
  labels: { singular: 'Sprungmarke', plural: 'Sprungmarken' },
  fields: [
    {
      name: 'anchor',
      type: 'text',
      label: 'Name der Sprungmarke',
      required: true,
      admin: {
        description:
          'Kleinbuchstaben, Ziffern und Bindestriche, z. B. „tickets“. Ergibt den Link /seite#tickets. Nicht mehr ändern, wenn andere schon darauf verlinken.',
      },
      validate: (value: unknown) =>
        typeof value === 'string' && ANCHOR_PATTERN.test(value)
          ? true
          : 'Nur Kleinbuchstaben, Ziffern und Bindestriche, z. B. „tickets“.',
    },
  ],
}
