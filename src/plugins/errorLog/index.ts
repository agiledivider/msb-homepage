import type { Config, Plugin } from 'payload'
import { viewMeta } from '@/lib/adminMeta'
import { errorEndpoints } from './endpoints'

/**
 * Server errors in the admin (S6.12): the view /admin/fehler with its sidebar
 * link, for admins only, and the endpoints of its test button. Errors get in
 * through src/instrumentation.ts (Next) and ./logger.ts (Payload, jobs).
 */
export const errorsAdmin =
  (): Plugin =>
  (config: Config): Config => ({
    ...config,
    admin: {
      ...config.admin,
      components: {
        ...config.admin?.components,
        afterNavLinks: [
          ...(config.admin?.components?.afterNavLinks ?? []),
          '/plugins/errorLog/components/ErrorsNavLink#ErrorsNavLink',
        ],
        views: {
          ...config.admin?.components?.views,
          fehler: {
            Component: '/plugins/errorLog/components/ErrorsView#ErrorsView',
            path: '/fehler',
            meta: viewMeta('Fehler', 'Fehler auf dem Server der Website.'),
          },
        },
      },
    },
    endpoints: [...(config.endpoints ?? []), ...errorEndpoints],
  })
