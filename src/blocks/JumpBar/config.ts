import type { Block } from 'payload'

/**
 * Sprungleiste — one link per section of the page (S3.6). It has nothing to
 * fill in: src/blocks/outline.ts reads the sections from the other blocks.
 */
export const JumpBar: Block = {
  slug: 'jumpBar',
  interfaceName: 'JumpBarBlock',
  labels: { singular: 'Sprungleiste', plural: 'Sprungleisten' },
  fields: [
    {
      type: 'group',
      label: 'Füllt sich von selbst',
      admin: {
        description:
          'Zeigt für jeden Abschnitt der Seite einen Link, der dorthin springt. Die Namen sind die Überschriften der Abschnitte: Änderst du eine Überschrift, ändert sich auch der Link. Abschnitte ohne Überschrift oder ohne Inhalt fehlen in der Leiste, und bei weniger als zwei Abschnitten erscheint sie nicht. Am besten steht sie direkt unter dem Seitenkopf.',
      },
      fields: [],
    },
  ],
}
