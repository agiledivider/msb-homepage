import type { Config } from 'payload'

type AdminMeta = NonNullable<NonNullable<Config['admin']>['meta']>

const SITE = 'MakerSpace Bonn'

/**
 * What a chat shows when someone shares a CMS link (S9.11). Every page gets the
 * same card: it must never name a draft, a file or any other content.
 * No picture: it would only repeat the name (Falk, 2026-12-25).
 */
const linkCard = (title: string, description: string) => ({
  type: 'website' as const,
  locale: 'de_DE',
  siteName: SITE,
  title,
  description,
})

export const adminMeta: AdminMeta = {
  titleSuffix: `· ${SITE}`,
  // S1.7: the signet on a dark tile, so the CMS tab differs from the site's (pnpm icons)
  icons: [
    { rel: 'icon', type: 'image/svg+xml', url: '/icons/admin-icon.svg' },
    { rel: 'icon', type: 'image/png', sizes: '32x32', url: '/icons/admin-icon-32.png' },
  ],
  defaultOGImageType: 'off', // no generated picture, and no public /api/og
  openGraph: linkCard(`CMS · ${SITE}`, 'Hier schreiben und pflegen Mitglieder die Inhalte der Website.'),
}

/** Tab title and link card of a view of our own; without it Payload calls the page "Payload". */
export const viewMeta = (title: string, description: string): AdminMeta => ({
  title,
  description,
  keywords: '',
  openGraph: linkCard(`${title} · ${SITE}`, description),
})
