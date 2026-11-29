import type { Config, Plugin } from 'payload'
import type { PreviewCollection } from '@/lib/previewToken'
import { PreviewShares } from './collection'
import { previewShareEndpoints } from './endpoints'

/**
 * Editors share one draft with people who have no CMS account (S5.25): the
 * `preview-shares` collection, its endpoints, and a "Teilen" popup in the
 * document controls of the given collections. The public side is
 * /preview/link, read through `findByPreviewToken` (src/lib/publicData.ts).
 */
export const previewSharing =
  (collections: readonly PreviewCollection[]): Plugin =>
  (config: Config): Config => {
    const targets = new Set<string>(collections)
    return {
      ...config,
      collections: [
        ...(config.collections ?? []).map((col) =>
          targets.has(col.slug)
            ? {
                ...col,
                admin: {
                  ...col.admin,
                  components: {
                    ...col.admin?.components,
                    edit: {
                      ...col.admin?.components?.edit,
                      beforeDocumentControls: [
                        ...(col.admin?.components?.edit?.beforeDocumentControls ?? []),
                        '/plugins/previewShare/components/SharePanel#SharePanel',
                      ],
                    },
                  },
                },
              }
            : col,
        ),
        PreviewShares,
      ],
      endpoints: [...(config.endpoints ?? []), ...previewShareEndpoints()],
    }
  }
