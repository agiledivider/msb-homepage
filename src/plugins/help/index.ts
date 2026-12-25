import type { Config, Plugin } from 'payload'
import { viewMeta } from '@/lib/adminMeta'
import { HELP_PATH } from './videos'

const HELP_LINK = '/plugins/help/components/HelpLink#HelpLink'
/** Collections whose form links to a video, by its id. */
const LINKED: Record<string, string> = {
  blog: 'blogbeitrag',
  events: 'event',
  'payload-mcp-api-keys': 'ki-zugang',
}

/**
 * Tutorial videos in the admin (S5.44): the view /admin/hilfe with its sidebar
 * link, and an "Anleitung" link on the forms the videos explain.
 * Runs after the plugins that add those collections.
 */
export const editorHelp =
  (): Plugin =>
  (config: Config): Config => ({
    ...config,
    collections: config.collections?.map((c) => {
      const video = LINKED[c.slug]
      if (!video) return c
      const edit = c.admin?.components?.edit
      const link = { path: HELP_LINK, clientProps: { video } }
      return {
        ...c,
        admin: {
          ...c.admin,
          components: {
            ...c.admin?.components,
            edit: { ...edit, beforeDocumentControls: [link, ...(edit?.beforeDocumentControls ?? [])] },
          },
        },
      }
    }),
    admin: {
      ...config.admin,
      components: {
        ...config.admin?.components,
        afterNavLinks: [
          ...(config.admin?.components?.afterNavLinks ?? []),
          '/plugins/help/components/HelpNavLink#HelpNavLink',
        ],
        views: {
          ...config.admin?.components?.views,
          hilfe: {
            Component: '/plugins/help/components/HelpView#HelpView',
            path: HELP_PATH,
            meta: viewMeta(
              'Hilfe zum CMS',
              'Kurze Videos und Anleitungen: Beiträge und Events anlegen, KI verbinden, Bilder hochladen.',
            ),
          },
        },
      },
    },
  })
